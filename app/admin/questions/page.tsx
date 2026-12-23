import { redirect } from "next/navigation";
import { QuestionsFlow } from "@/app/admin/_components/QuestionsFlow";
import { AdminLayout } from "@/components/AdminLayout";
import { CinemaBackground } from "@/components/CinemaBackground";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { getExistingAnswerCandidates } from "@/lib/adminAnswerCandidates";
import { prisma } from "@/lib/prisma";

const categoryOrder: Record<string, number> = {
  photo: 0,
  video: 1,
  music: 2
};

export default async function AdminQuestionsPage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  await ensureCategories();
  const [categories, topics, existingAnswerCandidates] = await Promise.all([
    prisma.quizType.findMany({ orderBy: { type: "asc" } }),
    prisma.topicCard.findMany({ include: { quizType: true }, orderBy: { title: "asc" } }),
    getExistingAnswerCandidates()
  ]);

  const serializedCategories = categories
    .map((category) => ({ id: category.id, type: category.type, name: category.name }))
    .sort((left, right) => (categoryOrder[left.type] ?? 99) - (categoryOrder[right.type] ?? 99));
  const serializedTopics = topics.map((topic) => ({
    id: topic.id,
    title: topic.title,
    description: topic.description,
    coverImage: topic.coverImage,
    quizTypeId: topic.quizTypeId,
    quizType: {
      id: topic.quizType.id,
      type: topic.quizType.type,
      name: topic.quizType.name
    }
  }));

  return (
    <AdminLayout>
      <CinemaBackground />
      <div className="mb-6 overflow-hidden rounded-[30px] border border-white/70 bg-[linear-gradient(135deg,rgba(255,255,255,0.92),rgba(255,255,255,0.70)),radial-gradient(circle_at_right,rgba(124,58,237,0.16),transparent_42%)] p-5 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur md:p-6">
        <div>
          <div className="mb-2 inline-flex rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-violet-800">Медиа-вопросы</div>
          <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-foreground">Вопросы</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Выберите тип вопроса, затем тему и добавьте медиа-вопрос.</p>
        </div>
      </div>
      <QuestionsFlow categories={serializedCategories} topics={serializedTopics} existingAnswerCandidates={existingAnswerCandidates} />
    </AdminLayout>
  );
}
