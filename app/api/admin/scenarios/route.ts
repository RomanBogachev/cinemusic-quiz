import { requireAdmin } from "@/lib/auth";
import { scenario } from "@/lib/scenario";
import { prisma } from "@/lib/prisma";
export async function POST(request: Request) {
  const error = requireAdmin();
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
  const parsed = scenario.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const issue = first.code === "invalid_union" ? first.unionErrors[0].issues[0] : first;
    return Response.json(
      { error: body?.schemaVersion !== "1.0" ? "Требуется версия 1.0" : issue.path.join(".") + " — " + issue.message },
      { status: 400 },
    );
  }
  const { quiz } = parsed.data;
  const action = new URL(request.url).searchParams.get("action");
  return prisma.$transaction(async (tx) => {
    const type = await tx.quizType.findUniqueOrThrow({ where: { type: quiz.category } });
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
        quizTypeId: type.id,
        published: false,
        questions: {
          createMany: {
            data: quiz.questions.map(({ question, order, type, answer, ...metadata }) => ({
              title: question,
              sortOrder: order,
              mediaType: type,
              answer: answer.correct,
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
