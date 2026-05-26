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
        <div className="group relative overflow-hidden rounded-[30px] border border-white/70 bg-white/[0.88] p-5 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-[0_26px_80px_rgba(15,23,42,0.14)]">
          <div className="pointer-events-none absolute inset-y-0 right-0 w-36 bg-[radial-gradient(circle_at_center,rgba(0,122,255,0.16),transparent_66%)]" />
          <div className="relative flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-primary/70">Темы</div>
            <div className="mt-1 text-5xl font-extrabold tracking-[-0.04em] text-foreground">{topics}</div>
            <p className="mt-1 text-sm text-muted">Карточки для игровых раундов</p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary shadow-[0_12px_30px_rgba(0,122,255,0.12)] transition group-hover:scale-105">
            <Layers3 size={22} />
          </div>
          </div>
        </div>
        <div className="group relative overflow-hidden rounded-[30px] border border-white/70 bg-white/[0.88] p-5 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-[0_26px_80px_rgba(15,23,42,0.14)]">
          <div className="pointer-events-none absolute inset-y-0 right-0 w-36 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.16),transparent_66%)]" />
          <div className="relative flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-primary/70">Вопросы</div>
            <div className="mt-1 text-5xl font-extrabold tracking-[-0.04em] text-foreground">{questions}</div>
            <p className="mt-1 text-sm text-muted">Медиа-задания в базе</p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 shadow-[0_12px_30px_rgba(16,185,129,0.12)] transition group-hover:scale-105">
            <FileQuestion size={22} />
          </div>
          </div>
        </div>
      </section>
      <LatestQuestionsTable />
    </AdminLayout>
  );
}
