import { notFound } from "next/navigation";
import { AuthRequiredCard } from "@/components/AuthRequiredCard";
import { CinemaBackground } from "@/components/CinemaBackground";
import { QuestionPlayer } from "@/components/QuestionPlayer";
import { getCurrentAdminUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { QuestionMediaType } from "@/lib/types";

function isQuestionMediaType(value: string): value is QuestionMediaType {
  return value === "image" || value === "audio" || value === "video";
}

export default async function TopicPage({ params }: { params: { id: string } }) {
  const adminUser = await getCurrentAdminUser();

  if (!adminUser) {
    return (
      <main className="relative min-h-screen overflow-hidden px-5 py-8 text-white md:px-10">
        <CinemaBackground variant="theater" />
        <AuthRequiredCard />
      </main>
    );
  }

  const topic = await prisma.topicCard.findUnique({
    where: { id: params.id },
    include: {
      quizType: true,
      questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }
    }
  });

  if (!topic) notFound();

  const questions = topic.questions
    .filter((question) => isQuestionMediaType(question.mediaType))
    .map((question) => ({ ...question, mediaType: question.mediaType as QuestionMediaType }));

  return (
    <QuestionPlayer key={topic.id} topicId={topic.id} category={topic.quizType.type} topicTitle={topic.title} questions={questions} />
  );
}
