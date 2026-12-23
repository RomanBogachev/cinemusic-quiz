import { notFound } from "next/navigation";
import { AuthRequiredCard } from "@/components/AuthRequiredCard";
import { QuestionPlayer } from "@/components/QuestionPlayer";
import { getCurrentAdminUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { QuestionMediaType } from "@/lib/types";

function isQuestionMediaType(value: string): value is QuestionMediaType {
  return value === "text" || value === "image" || value === "audio" || value === "video";
}

export default async function TopicPage({ params }: { params: { id: string } }) {
  const adminUser = await getCurrentAdminUser();

  if (!adminUser) {
    return (
      <main className="quiz-shell">
        <AuthRequiredCard />
      </main>
    );
  }

  const topic = await prisma.topicCard.findUnique({
    where: { id: params.id, published: true },
    include: {
      quizType: true,
      questions: {
        select: {
          id: true,
          title: true,
          mediaType: true,
          mediaFilePath: true,
          audioStart: true,
          audioOnePath: true,
          audioThreePath: true,
          audioFivePath: true,
          audioTenPath: true,
          videoStart: true,
          videoEnd: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!topic) notFound();

  const questions = topic.questions
    .filter((question) => isQuestionMediaType(question.mediaType))
    .map((question) => ({
      ...question,
      mediaFilePath: question.mediaFilePath ?? "",
      mediaType: question.mediaType as QuestionMediaType,
    }));

  return (
    <QuestionPlayer
      key={topic.id}
      topicId={topic.id}
      category={topic.quizType.type}
      topicTitle={topic.title}
      questions={questions}
    />
  );
}
