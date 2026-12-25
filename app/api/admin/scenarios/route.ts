import { getCategoryMeta } from "@/lib/categories";
import { requireAdmin } from "@/lib/auth";
import { scenario } from "@/lib/scenario";
import { scenarioV2 } from "@/lib/scenarioV2";
import { importQuiz } from "@/lib/importScenario";
import { prisma } from "@/lib/prisma";
export async function POST(request: Request) {
  const error = await requireAdmin();
  if (error) return error;
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let raw = "",
    size = 0;
  while (reader) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 4194304) {
      await reader.cancel();
      return Response.json({ error: "Максимум 4 МиБ" }, { status: 413 });
    }
    raw += decoder.decode(chunk.value, { stream: true });
  }
  let body;
  try {
    body = JSON.parse(raw + decoder.decode());
  } catch {
    return Response.json({ error: "Некорректный JSON" }, { status: 400 });
  }
  if (body?.schemaVersion !== "1.0" && body?.schemaVersion !== "2.0") {
    return Response.json({
      error: "Неизвестная версия сценария",
      issues: [{ field: "schemaVersion", number: null, message: 'Укажите строку "2.0" или "1.0"' }],
    }, { status: 400 });
  }
  const parsed = (body.schemaVersion === "1.0" ? scenario : scenarioV2).safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((first) => {
      const index = first.path[2];
      const text = body?.quiz?.questions?.[index]?.type === "text";
      const issue = first.code === "invalid_union" ? first.unionErrors[text ? 1 : 0].issues[0] : first;
      const field = issue.path.join(".");
      const message =
        issue.code === "invalid_literal" && issue.path.at(-1) === "type"
          ? "Тип медиавопроса не соответствует категории квиза"
          : issue.code === "custom"
          ? issue.message
          : issue.code === "unrecognized_keys"
            ? "Лишние поля: " + issue.keys.join(", ")
            : issue.code === "too_small"
              ? "Заполните поле или проверьте минимальное значение"
              : "Проверьте тип и допустимое значение";
      return { field, number: typeof index === "number" ? index + 1 : null, message };
    });
    return Response.json(
      { error: "Исправьте ошибки в сценарии", issues },
      { status: 400 },
    );
  }
  const quiz = importQuiz(parsed.data);
  const action = new URL(request.url).searchParams.get("action");
  const category = getCategoryMeta(quiz.category);
  if (!category) return Response.json({ error: "Неизвестная категория" }, { status: 400 });
  return prisma.$transaction(async (tx) => {
    // Serialize the duplicate check with creation, leaving explicit copies possible.
    if (action === "create" || action === "copy") await tx.$executeRaw`SELECT pg_advisory_xact_lock(86105291)`;
    const duplicate = await tx.topicCard.findFirst({
      where: {
        OR: [
          { title: { equals: quiz.title, mode: "insensitive" } },
          ...(quiz.externalId ? [{ externalId: quiz.externalId }] : []),
        ],
      },
      select: { id: true },
    });
    if (action !== "copy" && (action !== "create" || duplicate)) return Response.json({ quiz, duplicate: !!duplicate });
    const topic = await tx.topicCard.create({
      data: {
        title: quiz.title,
        description: quiz.description,
        externalId: quiz.externalId,
        quizType: {
          connectOrCreate: {
            where: { type: category.type },
            create: { type: category.type, name: category.name, slug: category.type },
          },
        },
        published: false,
        questions: {
          createMany: {
            data: quiz.questions.map(({ question, order, type, answer, videoMuted, videoUnmuteOnAnswer, ...metadata }) => ({
              title: question,
              sortOrder: order,
              mediaType: type,
              answer: answer.correct,
              videoMuted,
              videoUnmuteOnAnswer,
              metadata,
            })),
          },
        },
      },
      select: { id: true },
    });
    return Response.json(topic, { status: 201 });
  });
}
