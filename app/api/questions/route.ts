import { AudioClipError, prepareAudio } from "@/lib/audioClips";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getMediaTypeFromQuizType } from "@/lib/mediaTypes";
import { prisma } from "@/lib/prisma";
import { ready } from "@/lib/ready";
import { descriptionPosition } from "@/lib/descriptionOrder";
import { descriptionQuestionSchema, questionSchema } from "@/lib/validation";
import { removePublicUpload } from "@/lib/files";
import { trimVideoSegment } from "@/lib/videoProcessing";
import { getCategoryDisplayName } from "@/lib/categories";

export const dynamic = "force-dynamic";

function normalizeSearchValue(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'`.,!?;:()[\]{}<>/\\|_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export async function GET(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const topicId = request.nextUrl.searchParams.get("topicId");
  const pageParam = request.nextUrl.searchParams.get("page");
  const limitParam = request.nextUrl.searchParams.get("limit");
  const searchQuery = normalizeSearchValue(request.nextUrl.searchParams.get("q") ?? "");

  if (pageParam || limitParam) {
    const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(limitParam ?? "10", 10) || 10));
    const where = topicId ? { topicCardId: topicId } : {};

    if (searchQuery) {
      const questions = await prisma.question.findMany({
        where,
        include: { topicCard: { include: { quizType: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      const searchWords = searchQuery.split(" ").filter((word) => word.length >= 2);
      const filteredItems = questions.filter((question) => {
        const categoryName = getCategoryDisplayName(question.topicCard.quizType.type);
        const searchableValue = normalizeSearchValue(
          [question.title, question.answer, question.topicCard.title, categoryName, question.topicCard.quizType.name]
            .filter(Boolean)
            .join(" "),
        );
        return (
          searchableValue.includes(searchQuery) ||
          (searchWords.length > 0 && searchWords.every((word) => searchableValue.includes(word)))
        );
      });

      return NextResponse.json({
        items: filteredItems.slice((page - 1) * limit, page * limit),
        page,
        limit,
        total: filteredItems.length,
        totalPages: Math.max(1, Math.ceil(filteredItems.length / limit)),
      });
    }

    const [items, total] = await Promise.all([
      prisma.question.findMany({
        where,
        include: { topicCard: { include: { quizType: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.question.count({ where }),
    ]);
    return NextResponse.json({
      items,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  }

  const questions = await prisma.question.findMany({
    where: topicId ? { topicCardId: topicId } : {},
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return NextResponse.json(questions);
}

export async function POST(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const body = (await request.json()) as { topicCardId?: string; mediaType?: string };
  const topic = body.topicCardId
    ? await prisma.topicCard.findUnique({ where: { id: body.topicCardId }, include: { quizType: true } })
    : null;
  if (!topic) {
    return NextResponse.json({ error: "Тема не найдена" }, { status: 400 });
  }

  const description = topic.quizType.type === "description";
  const schema = description ? descriptionQuestionSchema : questionSchema;
  const parsed = schema.safeParse({
    ...body,
    mediaType: body.mediaType === "text" ? "text" : getMediaTypeFromQuizType(topic.quizType.type),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Некорректные данные" }, { status: 400 });
  }
  let data = parsed.data;
  let clips: Awaited<ReturnType<typeof prepareAudio>>;
  let trimmedVideo: Awaited<ReturnType<typeof trimVideoSegment>> | null = null;

  try {
    if (data.mediaType === "text") {
      data.mediaFilePath = null;
      if (data.metadata) delete data.metadata.media;
    }
    if (data.mediaType === "video" && data.mediaFilePath) {
      trimmedVideo = await trimVideoSegment({
        mediaFilePath: data.mediaFilePath,
        start: data.videoStart ?? 0,
        end: data.videoEnd ?? 0,
      });
      data = {
        ...data,
        mediaFilePath: trimmedVideo.outputPublicPath,
        videoStart: 0,
        videoEnd: trimmedVideo.duration,
      };
    }

    clips = await prepareAudio(data);
    const question = await prisma.$transaction(async (tx) => {
      if (description && data.sortOrder) {
        data.sortOrder = await descriptionPosition(tx, topic.id, data.sortOrder);
      } else if (!data.sortOrder) {
        // Serialize automatic numbering for concurrent additions to the same quiz.
        await tx.$queryRaw`SELECT id FROM "TopicCard" WHERE id = ${topic.id} FOR UPDATE`;
        const { _max } = await tx.question.aggregate({ where: { topicCardId: topic.id }, _max: { sortOrder: true } });
        data.sortOrder = (_max.sortOrder ?? 0) + 1;
      }
      const q = await tx.question.create({ data });
      if (!ready(q, topic.quizType.type)) await tx.topicCard.update({ where: { id: q.topicCardId }, data: { published: false } });
      return q;
    });
    await clips?.committed();
    return NextResponse.json(question, { status: 201 });
  } catch (error) {
    await clips?.rolledBack();
    if (error instanceof AudioClipError) return NextResponse.json({ error: error.message }, { status: 422 });
    if (trimmedVideo) {
      await removePublicUpload(trimmedVideo.outputPublicPath);
    }
    const message = error instanceof Error ? error.message : "Не удалось сохранить вопрос";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
