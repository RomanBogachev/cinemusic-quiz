"use client";
import type { Question, TopicCard, QuizType } from "@prisma/client";
import { CircleCheck, FileWarning, Plus, Eye, ArrowLeft, ArrowRight, FolderInput } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { getCategoryDisplayName } from "@/lib/categories";
import { MEDIA_TYPE_LABELS } from "@/lib/mediaTypes";
import type { QuestionMediaType } from "@/lib/types";
import type { ExistingAnswerCandidate } from "@/lib/adminAnswerCandidates";
import { TopicForm } from "./TopicForm";
import { QuestionForm } from "./QuestionForm";
import { DeleteButton } from "./DeleteButton";
import { Publication } from "./Publication";
import styles from "./Workspace.module.css";

type Row = {
  id: string;
  number: number;
  answer: string;
  title: string | null;
  type: string;
  missing: boolean;
  ready: boolean;
};
type Props = {
  topic: TopicCard & { quizType: QuizType };
  quizTypes: QuizType[];
  rows: Row[];
  current?: Question;
  answers: ExistingAnswerCandidate[];
  main: boolean;
  fill: boolean;
  filter: string;
};

export function Workspace({ topic, quizTypes, rows, current, answers, main, fill, filter }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const url = new URL(window.location.href);
    const saved = url.searchParams.get("saved") === "1";
    if (saved || url.searchParams.get("imported") === "1") {
      setMessage(saved ? "Вопрос сохранён" : "Квиз создан как черновик");
      url.searchParams.delete("saved");
      url.searchParams.delete("imported");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  const [pending, start] = useTransition();
  const selected = useRef<HTMLAnchorElement>(null);
  const base = "/admin/topics/" + topic.id;
  const total = rows.length;
  const count = rows.filter((q) => q.ready).length;
  const missing = rows.filter((q) => q.missing).length;
  const position = rows.find((q) => q.id === current?.id)?.number ?? 0;
  const visible = rows.filter(
    (r) =>
      (filter === "missing" ? r.missing : filter === "issues" ? !r.ready : true) &&
      [r.answer, r.title, r.number].join(" ").toLowerCase().includes(search.toLowerCase().trim()),
  );
  const previous = visible.filter((r) => r.number < position).at(-1);
  const next = visible.find((r) => r.number > position) ?? visible.find((r) => r.number < position);
  const url = (id = "", by = filter) =>
    base +
    "?tab=questions" +
    (fill ? "&mode=fill" : "") +
    "&filter=" +
    encodeURIComponent(by) +
    (id ? "&q=" + encodeURIComponent(id) : "");
  useEffect(() => {
    const row = selected.current;
    if (row?.parentElement) row.parentElement.scrollTop = row.offsetTop - row.parentElement.clientHeight / 3;
  }, [current?.id, filter, main]);
  function saved(payload: { ready?: boolean }, advance = false) {
    const proceed = advance && payload.ready;
    setMessage(
      advance && !payload.ready
        ? "Сохранено. Проверьте файл и параметры фрагмента."
        : proceed && !next
          ? "Последний вопрос в выборке сохранён. Проверьте готовность квиза."
          : "Изменения сохранены",
    );
    start(() => {
      if (proceed) router.replace(url(next?.id), { scroll: false });
      router.refresh();
    });
  }
  return (
    <section className={styles.workspace}>
      <header className={styles.heading}>
        <div>
          <Link href="/admin/topics">Квизы</Link> / {getCategoryDisplayName(topic.quizType.type)}
          <h1>{topic.title}</h1>
        </div>
        <div className={styles.actions}>
          <Link className="btn" href={base + "/preview" + (current ? "?q=" + current.id : "")}>
            <Eye size={16} />
            Предпросмотр
          </Link>
          <Publication id={topic.id} published={topic.published} />
        </div>
      </header>
      <div className={styles.heading}>
        <span>
          {topic.published
            ? "Опубликован"
            : count === total && total
              ? "Вопросы заполнены"
              : count
                ? "В процессе наполнения"
                : "Черновик"}
        </span>
        <span>
          Готово {count} из {total}
        </span>
      </div>
      <progress className={styles.progress} value={count} max={total || 1} aria-label="Готовность вопросов" />
      <nav className={styles.tabs} aria-label="Разделы квиза">
        <Link aria-current={main ? "page" : undefined} href={base + "?tab=main"}>
          Основное
        </Link>
        <Link
          aria-current={!main && !fill ? "page" : undefined}
          href={base + "?tab=questions" + (current ? "&q=" + current.id : "")}
        >
          Вопросы
        </Link>
        <Link aria-current={fill ? "page" : undefined} href={base + "?mode=fill"}>
          Наполнение · {missing}
        </Link>
        <Link className="btn" href={base + "/questions/new"}>
          <Plus size={16} />
          Добавить вопрос
        </Link>
      </nav>
      <p role="status">{pending ? "Обновление…" : message}</p>
      {main ? (
        <TopicForm topic={topic} quizTypes={quizTypes} />
      ) : (
        <div className={styles.columns} aria-busy={pending}>
          <aside className={styles.queue}>
            <div className={styles.heading}>
              <strong>Вопросы</strong>
              <span>
                {visible.length} из {total}
              </span>
            </div>
            <input
              type="search"
              aria-label="Поиск вопросов"
              className="input"
              placeholder="Ответ, вопрос или номер"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className={styles.filters}>
              {[
                ["all", "Все"],
                ["missing", "Без файла"],
                ["issues", "Не готовы"],
              ].map(([key, label]) => (
                <Link
                  aria-current={key === filter ? "true" : undefined}
                  key={key}
                  href={url("", key)}
                  scroll={false}
                  prefetch={false}
                >
                  {label}
                </Link>
              ))}
            </div>
            <div className={styles.rows}>
              {visible.map((r) => (
                <Link
                  key={r.id}
                  ref={r.id === current?.id ? selected : null}
                  className={styles.row}
                  prefetch={false}
                  scroll={false}
                  replace
                  href={url(r.id)}
                  aria-current={r.id === current?.id ? "step" : undefined}
                >
                  <span>{String(r.number).padStart(2, "0")}</span>
                  <div>
                    <strong>{r.answer || r.title}</strong>
                    <small>
                      {MEDIA_TYPE_LABELS[r.type as QuestionMediaType]} ·{" "}
                      {r.ready ? "Готов" : r.missing ? "Нет файла" : "Проверить"}
                    </small>
                  </div>
                  {r.ready ? <CircleCheck size={16} color="#83cfa6" /> : <FileWarning size={16} />}
                </Link>
              ))}
              {!visible.length && <p>{search ? "Нет совпадений" : "В этой выборке нет вопросов"}</p>}
            </div>
          </aside>
          <section className={styles.detail}>
            {current ? (
              <>
                <div className={styles.heading}>
                  <h2>
                    {position}. {current.answer}
                  </h2>
                  <div className={styles.questionActions}>
                    <Link className="btn" href={"/admin/questions/" + current.id + "/preview"}>
                      <Eye size={17} /> Просмотр вопроса
                    </Link>
                    <Link className={`btn ${styles.move}`} href={"/admin/questions/" + current.id}>
                      <FolderInput size={17} /> Перенести
                    </Link>
                    <DeleteButton
                      key={current.id}
                      endpoint={"/api/questions/" + current.id}
                      redirectTo={url(next?.id)}
                      iconOnly
                      confirmText={`Удалить вопрос №${position} «${current.answer}» из квиза «${topic.title}» без восстановления? Несохранённые правки будут потеряны. Медиафайл останется в хранилище.${total === 1 && topic.published ? " Квиз будет снят с публикации." : ""}`}
                    />
                    {previous && (
                      <Link className="btn" href={url(previous.id)} replace scroll={false} prefetch={false}>
                        <ArrowLeft size={17} /> Предыдущий
                      </Link>
                    )}
                    {next && (
                      <Link className="btn" href={url(next.id)} replace scroll={false} prefetch={false}>
                        {fill ? "Пропустить" : "Следующий"} <ArrowRight size={17} />
                      </Link>
                    )}
                  </div>
                </div>
                {topic.published && <p>Если сохранить неготовый вопрос, квиз снимется с публикации.</p>}
                <QuestionForm
                  key={current.id + current.updatedAt.toISOString() + fill + filter}
                  topics={[topic]}
                  lockedTopicId={topic.id}
                  question={current}
                  existingAnswerCandidates={answers}
                  workspace={fill ? "fill" : "edit"}
                  onSaved={saved}
                  pending={pending}
                />
              </>
            ) : (
              <div className="panel">
                <h2>
                  {!total ? "Добавьте первый вопрос" : !missing && fill ? "Все файлы добавлены" : "Выберите вопрос"}
                </h2>
                {total > 0 && <Link href={base + "?tab=questions"}>Показать все вопросы</Link>}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
