"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { Download, FileJson, FileUp, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { StudioDialog } from "@/components/StudioDialog";
import type { importQuiz } from "@/lib/importScenario";
import { getCategoryDisplayName } from "@/lib/categories";


type Issue = { field: string; number: number | null; message: string };
type Preview = { quiz: ReturnType<typeof importQuiz>; duplicate: boolean };
const downloads = [
  ["quiz-import.v2.0.template", "Скачать шаблон"],
  ["quiz-import.v2.0.example-photo", "Скачать пример"],
  ["quiz-import.v2.0.example-description", "Пример «Описание»"],
  ["quiz-import.v2.0.schema", "Скачать JSON Schema"],
];

export function ImportQuiz() {
  const open = useSearchParams().get("import") === "1";
  function showDialog(show: boolean) {
    const url = new URL(location.href);
    if (show) url.searchParams.set("import", "1");
    else url.searchParams.delete("import");
    window.history.replaceState(null, "", url);
  }

  return (
    <>
      <button type="button" className="btn" aria-haspopup="dialog" onClick={() => showDialog(true)}>
        <FileUp size={17} /> Импорт квиза
      </button>
      {open && <ImportDialog onClose={() => showDialog(false)} />}
    </>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const raw = useRef("");
  const [selected, setSelected] = useState<File>();
  const [preview, setPreview] = useState<Preview>();
  const [copy, setCopy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issues, setIssues] = useState<Issue[]>([]);
  const canImport = preview && (!preview.duplicate || copy) && !busy;

  function reset() {
    setSelected(undefined);
    setPreview(undefined);
    raw.current = "";
    setCopy(false);
    setError("");
    setIssues([]);
  }

  async function send(file?: File) {
    if (busy || (!file && !canImport)) return;
    setBusy(true);
    setError("");
    setIssues([]);
    try {
      if (file) {
        reset();
        setSelected(file);
        if (file.size > 4194304) return setError("Файл больше 4 МиБ. Выберите сценарий меньшего размера.");
        raw.current = await file.text();
      }
      const action = file ? "preview" : preview?.duplicate ? "copy" : "create";
      const response = await fetch("/api/admin/scenarios?action=" + action, {
        method: "POST",
        body: raw.current,
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.error === "Некорректный JSON") {
          setError("Некорректный JSON. Проверьте кавычки, запятые и парные скобки в файле.");
          try {
            JSON.parse(raw.current);
          } catch (reason) {
            if (reason instanceof SyntaxError) setIssues([{ field: "JSON", number: null, message: reason.message }]);
          }
        } else {
          setError(data.error || "Ошибка импорта");
          setIssues(data.issues ?? []);
        }
        return;
      }
      if (data.id) {
        const mode = preview?.quiz.questions.some((q) => q.type !== "text") ? "mode=fill" : "tab=questions";
        onClose();
        router.push("/admin/topics/" + data.id + "?" + mode + "&imported=1");
        return;
      }
      setPreview(data);
      setCopy(false);
    } catch {
      setError("Не удалось прочитать сценарий или получить ответ сервера. Повторите попытку.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <StudioDialog
      title="Импорт квиза"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn-primary" disabled={!canImport} onClick={() => send()}>
            Импортировать квиз
          </button>
        </>
      }
    >
      <div className="space-y-4 [overflow-wrap:anywhere]">
        <p className="text-muted">
          Загрузите JSON-сценарий. Квиз будет создан как черновик. Для категории «Описание» медиафайлы не нужны.
        </p>
        <input
          ref={input}
          hidden
          type="file"
          aria-label="Сценарий JSON"
          accept=".json,application/json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void send(file);
          }}
        />
        {selected ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--studio-bg)] p-3">
            <FileJson size={22} className="text-primary" />
            <div className="min-w-0 flex-[1_1_160px]">
              <strong>{selected.name}</strong>
              <p role="status" className="flex items-center gap-2 text-sm text-muted">
                <span>{selected.size.toLocaleString("ru-RU")} Б</span>
                {busy && <LoaderCircle size={16} className="motion-safe:animate-spin" />}
                {busy ? (preview ? "Импорт…" : "Проверка…") : preview ? "Проверен" : "Ошибка проверки"}
              </p>
            </div>
            <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
              <RefreshCw size={16} /> Заменить файл
            </button>
            <button type="button" className="btn" aria-label="Удалить файл" title="Удалить файл" disabled={busy} onClick={reset}>
              <Trash2 size={16} className="text-danger" />
            </button>
          </div>
        ) : (
          <>
            <div
              className={"grid justify-items-center gap-3 rounded-xl border border-dashed px-3 py-7 text-center " +
                (dragging ? "border-[var(--studio-gold)] bg-[#373128]" : "border-slate-500 bg-[var(--studio-bg)]")}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files.length === 1) void send(e.dataTransfer.files[0]);
                else setError("Выберите один JSON-файл");
              }}
            >
              <FileJson size={34} className="text-primary" />
              <div>
                <strong className="text-lg">Перетащите JSON-файл сюда</strong>
                <p className="text-muted">или выберите файл на компьютере</p>
              </div>
              <button type="button" className="btn" onClick={() => input.current?.click()}>Выбрать файл</button>
              <p className="text-sm text-muted">JSON 2.0 и 1.0 · до 4 МиБ</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {downloads.map(([file, label]) => (
                <a key={file} className="btn" download href={"/templates/" + file + ".json"}>
                  <Download size={16} /> {label}
                </a>
              ))}
            </div>
          </>
        )}
        {error && (
          <div role="alert" className="space-y-1 text-danger">
            <strong>{error}</strong>
            {issues.map((v, i) => (
              <p key={i} className="text-sm">
                {v.number && "Вопрос №" + v.number + " · "}
                {v.field || "Сценарий"} — {v.message}
              </p>
            ))}
          </div>
        )}
        {preview && (
          <>
            {preview.duplicate && (
              <div className="rounded-lg bg-[#373128] p-3 text-warning">
                <p>Совпадение названия или идентификатора. Исходный квиз сохранится.</p>
                <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
                  <input type="checkbox" checked={copy} disabled={busy} onChange={(e) => setCopy(e.target.checked)} />
                  Создать отдельную копию
                </label>
              </div>
            )}
            <QuizPreview quiz={preview.quiz} />
          </>
        )}
      </div>
    </StudioDialog>
  );
}

function QuizPreview({ quiz }: { quiz: ReturnType<typeof importQuiz> }) {
  const counts = new Map<string, number>();
  const key = (value: string) => value.trim().toLowerCase();
  quiz.questions.forEach((q) => {
    const k = key(q.answer.correct);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  });
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">{quiz.title}</h3>
      <p className="text-sm text-primary">
        {getCategoryDisplayName(quiz.category)} · Вопросов {quiz.questions.length}
        {quiz.category !== "description" && ` · Нужно файлов ${quiz.questions.filter((q) => q.type !== "text").length}`}
      </p>
      <p className="text-muted">{quiz.description}</p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th className="py-2 pr-2">№</th>
            <th className="w-2/5 pr-2">{quiz.category === "description" ? "Описание и ответ" : "Правильный ответ"}</th>
            <th>Заметки</th>
          </tr>
        </thead>
        <tbody>
          {quiz.questions.map((q) => (
            <tr key={q.order} className="border-t border-white/10 align-top">
              <td className="py-2 pr-2">{q.order}</td>
              <td className="py-2 pr-2">
                {q.type === "text" && <p className="whitespace-pre-wrap text-muted">{q.question}</p>}
                {q.answer.correct}
                {(counts.get(key(q.answer.correct)) ?? 0) > 1 && <span className="text-warning"> · Повтор ответа</span>}
              </td>
              <td className="whitespace-pre-wrap py-2 text-muted">{q.notes || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
