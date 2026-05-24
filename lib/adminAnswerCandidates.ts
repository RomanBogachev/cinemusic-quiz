import { prisma } from "@/lib/prisma";

export type ExistingAnswerCandidate = {
  id: string;
  answer: string;
  topicTitle: string;
  topicId: string;
  categoryType?: string;
};

export async function getExistingAnswerCandidates(): Promise<ExistingAnswerCandidate[]> {
  const questions = await prisma.question.findMany({
    select: {
      id: true,
      answer: true,
      topicCard: {
        select: {
          id: true,
          title: true,
          quizType: {
            select: {
              type: true
            }
          }
        }
      }
    },
    orderBy: { updatedAt: "desc" }
  });

  return questions
    .filter((question) => question.answer.trim().length > 0)
    .map((question) => ({
      id: question.id,
      answer: question.answer,
      topicId: question.topicCard.id,
      topicTitle: question.topicCard.title,
      categoryType: question.topicCard.quizType.type
    }));
}
