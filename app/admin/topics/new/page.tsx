import { redirect } from "next/navigation";
import { AdminLayout } from "@/components/AdminLayout";
import { TopicForm } from "@/app/admin/_components/TopicForm";
import { CinemaBackground } from "@/components/CinemaBackground";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { prisma } from "@/lib/prisma";

export default async function NewTopicPage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  await ensureCategories();
  const quizTypes = await prisma.quizType.findMany({ orderBy: { type: "asc" } });

  return (
    <AdminLayout>
      <CinemaBackground />
      <h1 className="mb-5 text-3xl font-extrabold tracking-[-0.04em] text-foreground">Новый квиз</h1>
      <TopicForm quizTypes={quizTypes} />
    </AdminLayout>
  );
}
