import { ready } from "@/lib/ready";
import { notFound, redirect } from "next/navigation";
import { AdminLayout } from "@/components/AdminLayout";
import { Workspace } from "@/app/admin/_components/Workspace";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { getExistingAnswerCandidates } from "@/lib/adminAnswerCandidates";
import { prisma } from "@/lib/prisma";

type Selection = { tab?: string; mode?: string; q?: string; filter?: string };

export default async function EditTopicPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Selection;
}) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  await ensureCategories();
  const [quizTypes, result, answers] = await Promise.all([
    prisma.quizType.findMany({ orderBy: { type: "asc" } }),
    prisma.topicCard.findUnique({
      where: { id: params.id },
      include: { quizType: true, questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] } },
    }),
    searchParams.tab === "main" || searchParams.mode === "fill" ? [] : getExistingAnswerCandidates(),
  ]);
  if (!result) notFound();
  const { questions, ...topic } = result;
  const rows = questions.map((q, i) => ({
    id: q.id,
    number: i + 1,
    answer: q.answer,
    title: q.title,
    type: q.mediaType,
    missing: q.mediaType !== "text" && !q.mediaFilePath && !ready(q),
    ready: ready(q),
  }));
  const main = searchParams.tab === "main";
  const fill = searchParams.mode === "fill";
  const filter = searchParams.filter ?? (fill ? "missing" : "all");
  const fallback =
    filter === "missing" ? rows.find((r) => r.missing) : filter === "issues" ? rows.find((r) => !r.ready) : rows[0];
  const current = questions.find((q) => q.id === (searchParams.q || fallback?.id));
  return (
    <AdminLayout>
      <Workspace
        key={topic.id}
        topic={topic}
        quizTypes={quizTypes}
        rows={rows}
        current={current}
        answers={answers}
        main={main}
        fill={fill}
        filter={filter}
      />
    </AdminLayout>
  );
}
