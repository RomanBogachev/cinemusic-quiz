import type { Prisma } from "@prisma/client";
import { isQuizType } from "./categories";
import { problem } from "./ready";
import { getMediaTypeFromQuizType } from "./mediaTypes";
import { createHash } from "node:crypto";

export async function inspectQuiz(tx: Prisma.TransactionClient, id: string) {
  const topic = await tx.topicCard.findUnique({
    where: { id },
    include: { quizType: true, questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] } },
  });
  if (!topic) return null;
  const issues: { id?: string; number?: number; message: string }[] = [];
  const category = topic.quizType.type;
  if (!topic.title.trim()) issues.push({ message: "Укажите название" });
  if (!isQuizType(category)) issues.push({ message: "Проверьте категорию" });
  if (!topic.questions.length) issues.push({ message: "Добавьте хотя бы один вопрос" });
  const numbers = new Set<number>();
  let ready = 0;
  const order = topic.questions.map((q, i) => {
    const message =
      q.mediaType !== "text" && q.mediaType !== getMediaTypeFromQuizType(category)
        ? "Тип вопроса не соответствует категории"
        : problem(q, category);
    if (message) issues.push({ id: q.id, number: i + 1, message });
    else ready++;
    numbers.add(q.sortOrder);
    return { id: q.id, from: q.sortOrder, to: i + 1 };
  });
  const renumber = numbers.size !== order.length || order.some((q) => q.from <= 0);
  const version = createHash("sha256")
    .update(JSON.stringify([topic.updatedAt, topic.questions.map((q) => [q.id, q.updatedAt])]))
    .digest("hex");
  return {
    title: topic.title,
    published: topic.published,
    issues,
    version,
    ready,
    total: order.length,
    order: renumber ? order : [],
  };
}
export type Readiness = NonNullable<Awaited<ReturnType<typeof inspectQuiz>>>;
