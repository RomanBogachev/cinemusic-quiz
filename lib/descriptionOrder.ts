import type { Prisma } from "@prisma/client";

// The editor uses one-based positions. Imported order numbers can have gaps.
// Lock the same topic as automatic numbering before reading its current order.
export async function descriptionPosition(
  tx: Prisma.TransactionClient,
  topicCardId: string,
  requested?: number,
  questionId?: string,
) {
  await tx.$queryRaw`SELECT id FROM "TopicCard" WHERE id = ${topicCardId} FOR UPDATE`;
  const siblings = await tx.question.findMany({
    where: { topicCardId, ...(questionId && { id: { not: questionId } }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, sortOrder: true },
  });
  const position = requested || siblings.length + 1;
  if (position > siblings.length + 1) throw new Error("Проверьте позицию вопроса");
  for (const [index, sibling] of siblings.entries()) {
    const sortOrder = index + 1 < position ? index + 1 : index + 2;
    if (sibling.sortOrder !== sortOrder) {
      await tx.question.update({ where: { id: sibling.id }, data: { sortOrder } });
    }
  }
  return position;
}
