import { AdminLayout } from "@/components/AdminLayout";
import { AdminLoginForm } from "@/app/admin/_components/AdminLoginForm";
import { LatestQuestionsTable } from "@/app/admin/_components/LatestQuestionsTable";
import { CinemaBackground } from "@/components/CinemaBackground";
import { FileQuestion, Layers3 } from "lucide-react";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { prisma } from "@/lib/prisma";

export default async function AdminPage() {
  if (!isAdminAuthenticated()) {
    const adminCount = await prisma.adminUser.count();
    return (
      <main className="min-h-screen px-5 py-8">
        <CinemaBackground />
        <AdminLoginForm setupMode={adminCount === 0} />
      </main>
    );
  }

  await ensureCategories();
  const [topics, questions] = await Promise.all([prisma.topicCard.count(), prisma.question.count()]);

  return (
    <AdminLayout>
      <CinemaBackground />
      <section className="grid gap-4 md:grid-cols-2">
        <div className="apple-card group flex items-center justify-between gap-4 p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-floating">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-primary/70">Темы</div>
            <div className="mt-1 text-5xl font-extrabold tracking-[-0.04em] text-foreground">{topics}</div>
            <p className="mt-1 text-sm text-muted">Карточки для игровых раундов</p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/15 bg-primary/10 text-primary transition group-hover:scale-105">
            <Layers3 size={22} />
          </div>
        </div>
        <div className="apple-card group flex items-center justify-between gap-4 p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-floating">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-primary/70">Вопросы</div>
            <div className="mt-1 text-5xl font-extrabold tracking-[-0.04em] text-foreground">{questions}</div>
            <p className="mt-1 text-sm text-muted">Медиа-задания в базе</p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/15 bg-primary/10 text-primary transition group-hover:scale-105">
            <FileQuestion size={22} />
          </div>
        </div>
      </section>
      <LatestQuestionsTable />
    </AdminLayout>
  );
}
