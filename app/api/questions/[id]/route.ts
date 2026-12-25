import { AudioClipError, prepareAudio } from "@/lib/audioClips";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getMediaTypeFromQuizType } from "@/lib/mediaTypes";
import { prisma } from "@/lib/prisma";
import { ready } from "@/lib/ready";
import { descriptionPosition } from "@/lib/descriptionOrder";
import { descriptionUpdateSchema, questionUpdateSchema } from "@/lib/validation";
import { Prisma } from "@prisma/client";
import { trimVideoSegment } from "@/lib/videoProcessing";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: { id: string } }) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const question = await prisma.question.findUnique({ where: { id: params.id }, include: { topicCard: true } });
  if (!question) {
    return NextResponse.json({ error: "Вопрос не найден" }, { status: 404 });
  }
  return NextResponse.json(question);
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const body = (await request.json()) as { topicCardId?: string; mediaType?: string; expectedUpdatedAt?: string };
  const existingQuestion = await prisma.question.findUnique({
    where: { id: params.id },
    include: { topicCard: { include: { quizType: true } } },
  });
  if (!existingQuestion) {
    return NextResponse.json({ error: "Вопрос не найден" }, { status: 404 });
  }

  const conflict = () =>
    NextResponse.json(
      { error: "Вопрос уже изменён. Скопируйте свои правки и обновите страницу перед повтором." },
      { status: 409 },
    );
  if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== existingQuestion.updatedAt.toISOString())
    return conflict();

  const nextTopic =
    body.topicCardId && body.topicCardId !== existingQuestion.topicCardId
      ? await prisma.topicCard.findUnique({ where: { id: body.topicCardId }, include: { quizType: true } })
      : existingQuestion.topicCard;
  if (!nextTopic) {
    return NextResponse.json({ error: "Тема не найдена" }, { status: 400 });
  }

  const existingExpectedMediaType = getMediaTypeFromQuizType(existingQuestion.topicCard.quizType.type);
  const nextExpectedMediaType = getMediaTypeFromQuizType(nextTopic.quizType.type);
  const description = nextTopic.quizType.type === "description";
  const moving = existingQuestion.topicCardId !== nextTopic.id;
  if (moving && description !== (existingQuestion.topicCard.quizType.type === "description")) {
    return NextResponse.json({ error: "Вопросы категории «Описание» можно переносить только внутри категории" }, { status: 400 });
  }
  const keepsLegacyMismatch =
    existingQuestion.mediaType !== existingExpectedMediaType &&
    nextTopic.id === existingQuestion.topicCardId &&
    (!body.mediaType || body.mediaType === existingQuestion.mediaType);

  const targetType = existingQuestion.mediaType === "text"
    ? "text"
    : keepsLegacyMismatch
      ? existingQuestion.mediaType
      : nextExpectedMediaType;
  const schema = description ? descriptionUpdateSchema : questionUpdateSchema;
  const parsed = schema.safeParse({
    ...(existingQuestion.mediaType === "text" && { title: existingQuestion.title }),
    videoMuted: targetType === "video" && existingQuestion.videoMuted,
    videoUnmuteOnAnswer: targetType === "video" && existingQuestion.videoUnmuteOnAnswer,
    ...body,
    mediaType: targetType,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Некорректные данные" }, { status: 400 });
  }

  let data = parsed.data;
  let clips: Awaited<ReturnType<typeof prepareAudio>>;
  let trimmedVideo: Awaited<ReturnType<typeof trimVideoSegment>> | null = null;
  const nextMediaType = data.mediaType ?? existingQuestion.mediaType;
  const nextMediaFilePath = data.mediaFilePath === undefined ? existingQuestion.mediaFilePath : data.mediaFilePath;
  const nextVideoStart = data.videoStart ?? existingQuestion.videoStart ?? 0;
  const nextVideoEnd = data.videoEnd ?? existingQuestion.videoEnd ?? 0;
  const videoRangeChanged =
    nextVideoStart !== (existingQuestion.videoStart ?? 0) || nextVideoEnd !== (existingQuestion.videoEnd ?? 0);
  const videoFileChanged = nextMediaFilePath !== existingQuestion.mediaFilePath;
  const shouldTrimVideo = nextMediaType === "video" && (videoFileChanged || videoRangeChanged);

  try {
    if (nextMediaType === "text") {
      data.mediaFilePath = null;
    }
    if (data.metadata && existingQuestion.metadata !== null) {
      const previous = existingQuestion.metadata;
      if (typeof previous !== "object" || Array.isArray(previous))
        return NextResponse.json({ error: "Неизвестный формат метаданных. Исходные данные сохранены." }, { status: 422 });
      data.metadata = { ...previous, ...data.metadata };
    }
    if (shouldTrimVideo && nextMediaFilePath) {
      trimmedVideo = await trimVideoSegment({
        mediaFilePath: nextMediaFilePath,
        start: nextVideoStart,
        end: nextVideoEnd,
      });
      data = {
        ...data,
        mediaFilePath: trimmedVideo.outputPublicPath,
        videoStart: 0,
        videoEnd: trimmedVideo.duration,
      };
    }

    clips = await prepareAudio(data, existingQuestion);
    const question = await prisma.$transaction(async (tx) => {
      if (description && (moving || data.sortOrder !== undefined)) {
        data.sortOrder = await descriptionPosition(tx, nextTopic.id, moving ? undefined : data.sortOrder, params.id);
      }
      const q = await tx.question.update({ where: { id: params.id, updatedAt: existingQuestion.updatedAt }, data });
      if (existingQuestion.topicCardId !== q.topicCardId)
        await tx.topicCard.updateMany({
          where: { id: existingQuestion.topicCardId, questions: { none: {} } },
          data: { published: false },
        });
      if (!ready(q, nextTopic.quizType.type)) await tx.topicCard.update({ where: { id: q.topicCardId }, data: { published: false } });
      return q;
    });
    await clips?.committed();
    // Other questions may still refer to either source. Detach without reclaiming shared files.
    return NextResponse.json({ ...question, ready: ready(question, nextTopic.quizType.type) });
  } catch (error) {
    await clips?.rolledBack();
    if (error instanceof AudioClipError) return NextResponse.json({ error: error.message }, { status: 422 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return conflict();
    const message = error instanceof Error ? error.message : "Не удалось сохранить вопрос";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  const authError = await requireAdmin();
  if (authError) return authError;
  await prisma.$transaction(async (tx) => {
    const removed = await tx.question.delete({ where: { id: params.id } });
    await tx.topicCard.updateMany({
      where: { id: removed.topicCardId, questions: { none: {} } },
      data: { published: false },
    });
  });
  return NextResponse.json({ ok: true });
}
