import Link from "next/link";
import { Publish } from "@/app/admin/_components/ScenarioActions";
import { ready } from "@/lib/ready";
import { editorial } from "@/lib/scenario";
import { notFound, redirect } from "next/navigation";
import { AdminLayout } from "@/components/AdminLayout";
import { CinemaBackground } from "@/components/CinemaBackground";
import { TopicForm } from "@/app/admin/_components/TopicForm";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { prisma } from "@/lib/prisma";

export default async function EditTopicPage({ params }: { params: { id: string } }) {
  if (!isAdminAuthenticated()) redirect("/admin");
  await ensureCategories();
  const [quizTypes, topic] = await Promise.all([
    prisma.quizType.findMany({ orderBy: { type: "asc" } }),
    prisma.topicCard.findUnique({
      where: { id: params.id },
      include: { quizType: true, questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
    }),
  ]);
  if (!topic) notFound();

  const count = topic.questions.filter(ready).length;
  return (
    <AdminLayout>
      <CinemaBackground />
      <div className="mb-5">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-foreground">Редактирование темы</h1>
          <p className="mt-1 text-sm text-muted">Измените название, описание или обложку темы.</p>
        </div>
      </div>
      <TopicForm quizTypes={quizTypes} topic={topic} />
      <section className="mt-5 rounded-3xl bg-white/90 p-5">
        <header className="flex flex-wrap items-center gap-4">
          <h2 className="font-bold">
            Готово {count} из {topic.questions.length} · {topic.published ? "Опубликовано" : "Черновик"}
          </h2>
          <Publish id={topic.id} published={topic.published} />
          <Link className="btn" href={"/admin/topics/" + topic.id + "/questions/new"}>
            Добавить вопрос
          </Link>
          {topic.questions.length > 0 && (
            <a download href={"/api/admin/scenarios/" + topic.id}>
              Экспорт сценария ↓
            </a>
          )}
        </header>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {["№", "Вопрос", "Ответ", "Источник", "Тип", "Статус", ""].map((v) => (
                  <th className="p-2" key={v}>
                    {v}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topic.questions.map((q, i) => {
                const src = editorial.parse(q.metadata ?? {}).source;
                return (
                  <tr key={q.id} className="border-t border-black/10">
                    {[
                      q.sortOrder || i + 1,
                      q.title || "Угадайте по фрагменту",
                      q.answer,
                      [src?.title, src?.year].join(" "),
                      q.mediaType,
                      ready(q) ? "Готов" : "Нужен файл",
                    ].map((v, j) => (
                      <td key={j} className="p-2">
                        {v}
                      </td>
                    ))}
                    <td>
                      <Link className="text-primary" href={"/admin/questions/" + q.id}>
                        Изменить / загрузить
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </AdminLayout>
  );
}
