import { requireAdmin } from "@/lib/auth";
import { scenario, editorial } from "@/lib/scenario";
import { prisma } from "@/lib/prisma";
import { ready } from "@/lib/ready";
type Context = { params: { id: string } };
export async function PATCH(request: Request, { params: { id } }: Context) {
  const error = requireAdmin();
  if (error) return error;
  const published = (await request.json().catch(() => null))?.published;
  if (typeof published !== "boolean") return Response.json({ error: "Нужен статус" }, { status: 400 });
  return prisma.$transaction(
    async (tx) => {
      const questions = await tx.question.findMany({ where: { topicCardId: id } });
      if (published && (!questions.length || !questions.every(ready)))
        return Response.json({ error: "Заполните все вопросы и проверьте файлы" }, { status: 409 });
      await tx.topicCard.update({ where: { id }, data: { published } });
      return Response.json({ published });
    },
    { isolationLevel: "Serializable" },
  );
}
export async function GET(_: Request, { params: { id } }: Context) {
  const error = requireAdmin();
  if (error) return error;
  const t = await prisma.topicCard.findUniqueOrThrow({
    where: { id },
    include: { quizType: true, questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
  });
  const numbered = t.questions.every((q, i, a) => q.sortOrder > 0 && (!i || a[i - 1].sortOrder !== q.sortOrder));
  const result = scenario.safeParse({
    schemaVersion: "1.0",
    quiz: {
      category: t.quizType.type,
      title: t.title,
      description: t.description,
      externalId: t.externalId ?? undefined,
      questions: t.questions.map((q, i) => ({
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
