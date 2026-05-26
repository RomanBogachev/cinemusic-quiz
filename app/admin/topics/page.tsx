import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { CinemaBackground } from "@/components/CinemaBackground";
import { DeleteButton } from "@/app/admin/_components/DeleteButton";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { getCategoryBadgeClassName, getCategoryCardClassName, getCategoryDisplayName } from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export default async function AdminTopicsPage() {
  if (!isAdminAuthenticated()) redirect("/admin");
  await ensureCategories();
  const topics = await prisma.topicCard.findMany({
    include: { quizType: true },
    orderBy: { createdAt: "desc" }
  });

  return (
    <AdminLayout>
      <CinemaBackground />
      <div className="mb-6 flex flex-col justify-between gap-3 rounded-[28px] border border-black/[0.06] bg-white/70 p-5 shadow-soft backdrop-blur md:flex-row md:items-end md:p-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-foreground">Темы</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Создавайте, редактируйте и удаляйте темы квиза.</p>
        </div>
        <Link
          href="/admin/topics/new"
          className="btn border border-emerald-500 bg-emerald-600 text-white shadow-[0_10px_28px_rgba(16,185,129,0.22)] hover:bg-emerald-700 focus-visible:ring-4 focus-visible:ring-emerald-300/45"
        >
          <Plus size={18} />
          Создать тему
        </Link>
      </div>
      <div className="space-y-3">
        {topics.map((topic) => (
          <div key={topic.id} className={`apple-card flex flex-col justify-between gap-4 overflow-hidden border p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-floating md:flex-row md:items-center ${getCategoryCardClassName(topic.quizType.type)}`}>
            <div className="flex min-w-0 items-center gap-4">
              {topic.coverImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={topic.coverImage} alt="" className="h-16 w-28 shrink-0 rounded-2xl object-cover shadow-soft" />
              ) : (
                <div className={`h-16 w-28 shrink-0 rounded-2xl border ${getCategoryBadgeClassName(topic.quizType.type)}`} />
              )}
              <div className="min-w-0">
                <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryBadgeClassName(topic.quizType.type)}`}>
                  {getCategoryDisplayName(topic.quizType.type)}
                </span>
                <Link href={`/admin/topics/${topic.id}`} className="mt-1.5 block truncate text-xl font-bold tracking-[-0.03em] text-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                  {topic.title}
                </Link>
                <p className="mt-1 line-clamp-1 text-sm leading-5 text-muted">{topic.description}</p>
              </div>
            </div>
            <div className="flex gap-2 self-end rounded-full border border-black/[0.06] bg-white/60 p-1 md:self-auto">
              <Link className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warning transition hover:bg-warning/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-warning/15" href={`/admin/topics/${topic.id}`} title="Редактировать" aria-label="Редактировать">
                <Pencil size={18} />
              </Link>
              <DeleteButton endpoint={`/api/topics/${topic.id}`} iconOnly />
            </div>
          </div>
        ))}
        {topics.length === 0 && <div className="apple-card p-5 text-sm text-muted">Тем пока нет.</div>}
      </div>
    </AdminLayout>
  );
}
