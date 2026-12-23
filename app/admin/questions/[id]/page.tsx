import { notFound, redirect } from "next/navigation";
import { AdminLayout } from "@/components/AdminLayout";
import { CinemaBackground } from "@/components/CinemaBackground";
import { QuestionForm } from "@/app/admin/_components/QuestionForm";
import { getExistingAnswerCandidates } from "@/lib/adminAnswerCandidates";
import { isAdminAuthenticated } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function EditQuestionPage({ params }: { params: { id: string } }) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  const [question, topics, existingAnswerCandidates] = await Promise.all([
    prisma.question.findUnique({ where: { id: params.id } }),
    prisma.topicCard.findMany({ include: { quizType: true }, orderBy: { title: "asc" } }),
    getExistingAnswerCandidates(),
  ]);
  if (!question) notFound();

  const ids = await prisma.question.findMany({
    where: { topicCardId: question.topicCardId },
    select: { id: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const i = ids.findIndex((q) => q.id === question.id);
  return (
    <AdminLayout>
      <CinemaBackground />
      <h1 className="mb-5 text-3xl font-extrabold tracking-[-0.04em] text-foreground">Редактирование вопроса</h1>
      <nav className="mb-3 flex gap-4">
        {[i - 1, i + 1].map(
          (j) =>
            ids[j] && (
              <a key={j} href={"/admin/questions/" + ids[j].id}>
                {j < i ? "← Предыдущий" : "Следующий →"}
              </a>
            ),
        )}
      </nav>
      <QuestionForm topics={topics} question={question} existingAnswerCandidates={existingAnswerCandidates} />
    </AdminLayout>
  );
}
