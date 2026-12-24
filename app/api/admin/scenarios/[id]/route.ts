import { contentNotes } from "@/lib/contentNotes";
import { requireAdmin } from "@/lib/auth";
import { scenario, editorial } from "@/lib/scenario";
import { prisma } from "@/lib/prisma";
import { inspectQuiz } from "@/lib/readiness";
import { Prisma } from "@prisma/client";
type Context = { params: { id: string } };
export async function PATCH(request: Request, { params: { id } }: Context) {
  const error = await requireAdmin();
  if (error) return error;
  const body = await request.json().catch(() => null);
  const normalize = body?.normalize === true;
  if (!normalize && typeof body?.published !== "boolean")
    return Response.json({ error: "Нужен статус" }, { status: 400 });
  try {
    return await prisma.$transaction(
      async (tx) => {
        const report = await inspectQuiz(tx, id);
        if (!report) return Response.json({ error: "Квиз не найден" }, { status: 404 });
        if ((normalize || body.version !== undefined) && body.version !== report.version)
          return Response.json({ error: "Квиз изменился. Повторите проверку." }, { status: 409 });
        if (normalize) {
          for (const row of report.order)
            if (row.from !== row.to) await tx.question.update({ where: { id: row.id }, data: { sortOrder: row.to } });
          return Response.json({ normalized: true });
        }
        if (body.published && (report.issues.length || report.order.length))
          return Response.json({ error: "Исправьте ошибки перед публикацией", report }, { status: 409 });
        await tx.topicCard.update({ where: { id }, data: { published: body.published } });
        return Response.json({ published: body.published });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034")
      return Response.json({ error: "Одновременная правка. Повторите проверку." }, { status: 409 });
    throw e;
  }
}
export async function GET(_: Request, { params: { id } }: Context) {
  const error = await requireAdmin();
  if (error) return error;
  const t = await prisma.topicCard.findUniqueOrThrow({
    where: { id },
    include: { quizType: true, questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] } },
  });
  // The legacy exporter represents new free-form notes in the v1 adminNotes field.
  const questions = t.questions.map((q) => {
    const value = q.metadata;
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.notes !== "string") return q;
    const { notes, ...legacy } = value;
    return { ...q, metadata: notes === contentNotes(legacy) ? legacy : { ...legacy, adminNotes: notes.trim() || undefined } };
  });
  if (questions.some((q) => !editorial.safeParse(q.metadata ?? {}).success))
    return Response.json({ error: "Проверьте данные брифа" }, { status: 422 });
  const numbered = t.questions.every((q, i, a) => q.sortOrder > 0 && (!i || a[i - 1].sortOrder !== q.sortOrder));
  const result = scenario.safeParse({
    schemaVersion: "1.0",
    quiz: {
      category: t.quizType.type,
      title: t.title,
      description: t.description,
      externalId: t.externalId ?? undefined,
      questions: questions.map((q, i) => ({
        ...editorial.parse(q.metadata ?? {}),
        order: numbered ? q.sortOrder : i + 1,
        type: q.mediaType,
        question: q.title?.trim() || undefined,
        answer: { correct: q.answer },
      })),
    },
  });
  if (!result.success)
    return Response.json({ error: "Проверьте наличие вопросов и соответствие категории" }, { status: 422 });
  return Response.json(result.data, {
    headers: { "Content-Disposition": 'attachment; filename="scenario.json"', "Cache-Control": "private, no-store" },
  });
}
