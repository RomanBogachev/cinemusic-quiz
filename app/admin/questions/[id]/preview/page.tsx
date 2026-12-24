import { notFound, redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Keep bookmarks to the former per-question preview working.
export default async function QuestionPreviewPage({ params }: { params: { id: string } }) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  const question = await prisma.question.findUnique({
    where: { id: params.id },
    select: { id: true, topicCardId: true },
  });
  if (!question) notFound();
  redirect(`/admin/topics/${question.topicCardId}/preview?q=${question.id}`);
}
