import { QuizStatus } from "./_components/QuizStatus";
import { AdminLayout } from "@/components/AdminLayout";
import { AdminLoginForm } from "@/app/admin/_components/AdminLoginForm";
import { LatestQuestionsTable } from "@/app/admin/_components/LatestQuestionsTable";
import { Catalog } from "@/app/admin/_components/Catalog";
import { ArrowRight, FileJson, Plus } from "lucide-react";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { getAdminCatalog } from "@/lib/adminCatalog";
import { getCategoryDisplayName } from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

export default async function AdminPage() {
  if (!(await isAdminAuthenticated())) {
    const adminCount = await prisma.adminUser.count();
    return (
      <main className="studio min-h-screen px-5 py-8">
        <AdminLoginForm setupMode={adminCount === 0} />
      </main>
    );
  }
  await ensureCategories();
  const [topics, totalQuestions] = await Promise.all([getAdminCatalog(), prisma.question.count()]);
  const drafts = topics.filter((t) => !t.published);
  const current =
    drafts.find((t) => t.missing) ?? drafts.find((t) => !t.valid) ?? drafts[0];
  const metrics = [
    { label: "Квизов", value: topics.length, filter: "all" },
    {
      label: "Опубликовано",
      value: topics.length - drafts.length,
      filter: "live",
    },
    { label: "Черновиков", value: drafts.length, filter: "draft" },
    { label: "Всего вопросов", value: totalQuestions, filter: "questions" },
    {
      label: "Вопросов опубликовано",
      value: topics.reduce((sum, t) => sum + (t.published ? t.total : 0), 0),
      filter: "published-questions",
    },
    {
      label: "Вопросов без медиа",
      value: topics.reduce((s, t) => s + t.missing, 0),
      filter: "files",
    },
  ];
  return (
    <AdminLayout>
      <div className="studio-heading">
        <h1>Обзор студии</h1>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href="/admin/topics?import=1">
            <FileJson size={17} />
            Импорт JSON
          </Link>
          <Link className="btn btn-primary" href="/admin/topics/new">
            <Plus size={17} />
            Создать квиз
          </Link>
        </div>
      </div>
      <div className="studio-metrics">
        {metrics.map((m) => (
          <Link
            className="panel"
            key={m.filter}
            href={m.filter === "questions" ? "#latest-questions" : "/admin/topics?filter=" + (m.filter === "published-questions" ? "live" : m.filter)}
          >
            <strong>{m.value}</strong>
            {m.label}
          </Link>
        ))}
      </div>
      {current && (
        <section className="studio-resume panel">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={current.coverImage || "/formats/" + current.category + ".webp"}
            alt=""
          />
          <div>
            <span className="studio-caption">
              Продолжить работу · {getCategoryDisplayName(current.category)}
            </span>
            <div className="mt-1 mb-3 flex flex-wrap items-center gap-2">
              <h2>{current.title}</h2>
              <QuizStatus {...current} />
            </div>
            <div className="flex gap-3 items-center text-sm mb-4">
              <progress value={current.complete} max={current.total || 1} />
              {current.complete} / {current.total} готово
            </div>
            <Link
              className="btn btn-primary"
              href={
                "/admin/topics/" +
                current.id +
                (current.missing ? "?mode=fill" : "?tab=questions")
              }
            >
              {current.missing ? "Продолжить наполнение" : "Открыть редактор"}{" "}
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      )}
      <div className="studio-heading mt-7">
        <h2>Последние изменения</h2>
        <Link className="studio-link" href="/admin/topics">
          Все квизы <ArrowRight size={16} />
        </Link>
      </div>
      <Catalog topics={topics.slice(0, 5)} recent />
      <LatestQuestionsTable />
    </AdminLayout>
  );
}
