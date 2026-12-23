import { ImportQuiz } from "@/app/admin/_components/ScenarioActions";
import { ready } from "@/lib/ready";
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

export default async function AdminTopicsPage({ searchParams }: { searchParams: { filter?: string } }) {
  if (!isAdminAuthenticated()) redirect("/admin");
  await ensureCategories();
  const topics = await prisma.topicCard.findMany({
    include: { quizType: true, questions: true },
    orderBy: { createdAt: "desc" },
  });

  const list = topics.map((t) => ({ ...t, count: t.questions.filter(ready).length }));
  const f = searchParams.filter;
  return (
    <AdminLayout>
      <CinemaBackground />
      <div className="mb-6 flex flex-col justify-between gap-3 overflow-hidden rounded-[30px] border border-white/70 bg-[linear-gradient(135deg,rgba(255,255,255,0.92),rgba(255,255,255,0.70)),radial-gradient(circle_at_right,rgba(16,185,129,0.16),transparent_42%)] p-5 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur md:flex-row md:items-end md:p-6">
        <div>
          <div className="mb-2 inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-emerald-800">
            Библиотека тем
          </div>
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
      <ImportQuiz />
      <nav className="mb-4 flex flex-wrap gap-3">
        {Object.entries({ all: "Все", draft: "Черновики", live: "Опубликованные", missing: "Требуют наполнения" }).map(
          ([k, v]) => (
            <Link className={(f || "all") === k ? "font-bold underline" : ""} key={k} href={"?filter=" + k}>
              {v}
            </Link>
          ),
        )}
      </nav>
      <div className="space-y-3">
        {list
          .filter((t) =>
            f === "draft"
              ? !t.published
              : f === "live"
                ? t.published
                : f === "missing"
                  ? !t.count || t.count < t.questions.length
                  : true,
          )
          .map((topic) => (
            <div
              key={topic.id}
              className={`flex flex-col justify-between gap-4 overflow-hidden rounded-[26px] border p-4 shadow-[0_14px_46px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.70)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_70px_rgba(15,23,42,0.13)] md:flex-row md:items-center ${getCategoryCardClassName(topic.quizType.type)}`}
            >
              <div className="flex min-w-0 items-center gap-4">
                {topic.coverImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={topic.coverImage}
                    alt=""
                    className="h-16 w-28 shrink-0 rounded-2xl object-cover shadow-soft"
                  />
                ) : (
                  <div
                    className={`h-16 w-28 shrink-0 rounded-2xl border ${getCategoryBadgeClassName(topic.quizType.type)}`}
                  />
                )}
                <div className="min-w-0">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryBadgeClassName(topic.quizType.type)}`}
                  >
                    {getCategoryDisplayName(topic.quizType.type)}
                  </span>
                  <Link
                    href={`/admin/topics/${topic.id}`}
                    className="mt-1.5 block truncate text-xl font-bold tracking-[-0.03em] text-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                  >
                    {topic.title}
                  </Link>
                  <p className="mt-1 line-clamp-1 text-sm leading-5 text-muted">{topic.description}</p>
                  <p className="text-sm">
                    {topic.published ? "Опубликовано" : "Черновик"} · Готово {topic.count} из {topic.questions.length} (
                    {Math.round((100 * topic.count) / (topic.questions.length || 1))}%) · Без медиа{" "}
                    {topic.questions.length - topic.count}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 self-end rounded-full border border-black/[0.06] bg-white/60 p-1 md:self-auto">
                <Link
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warning transition hover:bg-warning/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-warning/15"
                  href={`/admin/topics/${topic.id}`}
                  title="Редактировать"
                  aria-label="Редактировать"
                >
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
