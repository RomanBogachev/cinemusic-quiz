"use client";

import { Eye, FileQuestion, ImageIcon, Music, Pencil, Trash2, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCategoryBadgeClassName, getCategoryDisplayName } from "@/lib/categories";

type LatestQuestion = {
  id: string;
  title: string | null;
  answer: string | null;
  mediaType: string;
  mediaFilePath: string | null;
  topicCard: {
    id: string;
    title: string;
    quizType: {
      type: string;
      name: string;
    };
  };
};

type QuestionsResponse = {
  items: LatestQuestion[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type QuestionsTableProps = {
  title?: string;
  description?: string;
  limit?: number;
  showHeader?: boolean;
  topicId?: string;
  refreshKey?: number;
};

function QuestionThumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <small className="text-danger">Нет файла</small>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img loading="lazy" onError={() => setFailed(true)} src={src} alt="" className="h-12 w-12 rounded-xl object-cover shadow-soft" />;
}

function MediaPlaceholder({ mediaType }: { mediaType: string }) {
  const Icon = mediaType === "video" ? Video : mediaType === "audio" ? Music : mediaType === "image" ? ImageIcon : FileQuestion;
  return (
    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-black/[0.06] bg-black/[0.035] text-muted shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]">
      <Icon size={18} />
    </div>
  );
}

export function QuestionsTable({ title = "Последние добавленные вопросы", description, limit = 10, showHeader = true, topicId, refreshKey = 0 }: QuestionsTableProps) {
  const router = useRouter();
  const [data, setData] = useState<QuestionsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [fetching, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const revision = useRef(0);
  const loadQuestions = useCallback(async () => {
    const current = ++revision.current;
    setLoading(true);
    setError(null);
    try {
      const trimmedQuery = query.trim();
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
        sort: "createdAt:desc",
        refresh: refreshKey.toString()
      });
      if (topicId) params.set("topicId", topicId);
      if (trimmedQuery) params.set("q", trimmedQuery);
      const response = await fetch(`/api/questions?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось загрузить вопросы");
      const result = (await response.json()) as QuestionsResponse;
      if (current === revision.current) setData(result);
    } catch {
      if (current === revision.current) setError("Не удалось загрузить вопросы");
    } finally {
      if (current === revision.current) setLoading(false);
    }
  }, [limit, page, query, refreshKey, topicId]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  useEffect(() => {
    setPage(1);
  }, [topicId]);

  async function deleteQuestion(id: string) {
    const row = data?.items.find(item => item.id === id);
    if (!row || !confirm(`Удалить вопрос «${row.answer || row.title}» из квиза «${row.topicCard.title}» без восстановления? Файл сохранится. Если вопрос последний, квиз снимется с публикации.`)) return;
    setDeletingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/questions/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Не удалось удалить вопрос");
      router.refresh();
      const remainingItems = (data?.items.length ?? 0) - 1;
      if (remainingItems <= 0 && page > 1) {
        setPage((value) => value - 1);
      } else {
        await loadQuestions();
      }
    } catch {
      setError("Не удалось удалить вопрос");
    } finally {
      setDeletingId(null);
    }
  }

  // Keep the label and rows on the same response during a page transition.
  const shownPage = data?.page ?? 1;
  const loading = fetching || (!error && shownPage !== page);
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const firstShown = total === 0 ? 0 : (shownPage - 1) * limit + 1;
  const searchActive = query.trim().length > 0;
  const lastShown = Math.min(shownPage * limit, total);
  const visibleItems = data?.items ?? [];

  return (
    <section className={showHeader ? "mt-6" : "mt-0"}>
      {showHeader && (
        <div className="mb-3 flex flex-col justify-between gap-3 rounded-[28px] border border-white/70 bg-white/[0.82] p-4 shadow-[0_16px_52px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.80)] backdrop-blur md:flex-row md:items-end">
          <div>
            <h2 className="text-2xl font-extrabold tracking-[-0.04em] text-foreground">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            <p className="mt-1 text-xs text-muted">
              {searchActive ? `Найдено ${total}` : `Показано ${firstShown}-${lastShown} из ${total}`}
            </p>
          </div>
          <div className="flex flex-col gap-2 md:items-end">
            <label className="block w-full md:w-80">
              <span className="sr-only">Поиск вопросов</span>
              <input
                className="input h-11 border-black/[0.08] bg-white text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] transition focus:border-primary/50"
                type="search"
                value={query}
                onChange={(event) => { setPage(1); setQuery(event.target.value); }}
                placeholder="Найти вопрос..."
              />
            </label>
            <div className="text-xs font-semibold text-muted">
              {searchActive ? "Поиск по всей базе вопросов" : `Страница ${shownPage} из ${totalPages}`}
            </div>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-[28px] border border-white/70 bg-white/[0.90] p-0 shadow-[0_18px_58px_rgba(15,23,42,0.11),inset_0_1px_0_rgba(255,255,255,0.80)] backdrop-blur">
        <div className="overflow-x-auto">
          <table className="studio-recent min-w-[760px] w-full border-collapse text-left text-sm">
            <thead className="border-b border-black/[0.07] bg-slate-950 text-[11px] uppercase tracking-[0.12em] text-slate-100">
              <tr>
                <th className="px-5 py-3.5 font-bold">Медиа</th>
                <th className="px-5 py-3.5 font-bold">Ответ</th>
                <th className="px-5 py-3.5 font-bold">Квиз</th>
                <th className="px-5 py-3.5 font-bold">Категория</th>
                <th className="px-5 py-3.5 text-right font-bold">Управление</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {loading && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-muted">Загружаем вопросы...</td>
                </tr>
              )}
              {!loading && error && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-danger">{error}</td>
                </tr>
              )}
              {!loading && !error && !searchActive && data?.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-muted">Пока нет добавленных вопросов</td>
                </tr>
              )}
              {!loading && !error && (searchActive || (data?.items.length ?? 0) > 0) && visibleItems.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-muted">Ничего не найдено</td>
                </tr>
              )}
              {!loading && !error && visibleItems.map((question) => (
                <tr key={question.id} className="transition duration-200 hover:bg-primary/[0.055]">
                  <td className="px-5 py-3">
                    {question.mediaType === "image" && question.mediaFilePath ? (
                      <QuestionThumbnail key={question.mediaFilePath} src={question.mediaFilePath} />
                    ) : (
                      <MediaPlaceholder mediaType={question.mediaType} />
                    )}
                  </td>
                  <td className="px-5 py-3 font-semibold text-foreground">{question.answer || "Без названия"}</td>
                  <td className="px-5 py-3 text-muted">{question.topicCard.title}</td>
                  <td className="px-5 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryBadgeClassName(question.topicCard.quizType.type)}`}>
                      {getCategoryDisplayName(question.topicCard.quizType.type)}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Link href={`/admin/topics/${question.topicCard.id}/preview?q=${question.id}`} title="Предпросмотр" aria-label="Предпросмотр" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-primary transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15">
                        <Eye size={18} />
                      </Link>
                      <Link href={`/admin/questions/${question.id}`} title="Редактировать" aria-label="Редактировать" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warning transition hover:bg-warning/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-warning/15">
                        <Pencil size={18} />
                      </Link>
                      <button
                        type="button"
                        title="Удалить"
                        aria-label="Удалить"
                        disabled={deletingId === question.id}
                        onClick={() => void deleteQuestion(question.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-danger transition hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/15 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-black/[0.06] bg-slate-50 px-5 py-3.5 text-sm text-muted md:flex-row md:items-center">
          <span>{searchActive ? `Найдено ${total}` : `Показано ${firstShown}-${lastShown} из ${total}`}</span>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-ghost disabled:cursor-not-allowed disabled:opacity-45" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                Назад
              </button>
              <span className="px-2 font-semibold">Страница {shownPage} из {totalPages}</span>
              <button type="button" className="btn btn-ghost disabled:cursor-not-allowed disabled:opacity-45" disabled={page >= totalPages || loading} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>
                Вперёд
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function LatestQuestionsTable() {
  return <div id="latest-questions" className="scroll-mt-20"><QuestionsTable title="Последние добавленные вопросы" /></div>;
}
