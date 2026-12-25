import { isQuizType } from "@/lib/categories";
import { getMediaTypeFromQuizType } from "@/lib/mediaTypes";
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
  const expectedType = getMediaTypeFromQuizType(topic.quizType.type);
  const rows = questions.map((q, i) => ({
    id: q.id,
    number: i + 1,
    answer: q.answer,
    title: q.title,
    type: q.mediaType,
    missing: q.mediaType !== "text" && !q.mediaFilePath && !ready(q, topic.quizType.type),
    ready: (q.mediaType === "text" || q.mediaType === expectedType) && ready(q, topic.quizType.type),
  }));
  const valid = !!topic.title.trim() && isQuizType(topic.quizType.type) && rows.length > 0 &&
    rows.every((row, i) => row.ready && questions[i].sortOrder > 0 &&
      (i === 0 || questions[i].sortOrder !== questions[i - 1].sortOrder));
  const main = searchParams.tab === "main";
  const fill = expectedType !== "text" && searchParams.mode === "fill";
  const filter = expectedType === "text" && searchParams.filter === "missing" ? "all" : searchParams.filter ?? (fill ? "missing" : "all");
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
        valid={valid}
        main={main}
        fill={fill}
        filter={filter}
      />
    </AdminLayout>
  );
}
