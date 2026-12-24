"use client";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { FileUp } from "lucide-react";
import type { Scenario } from "@/lib/scenario";
import { getCategoryDisplayName } from "@/lib/categories";
import { MEDIA_TYPE_LABELS } from "@/lib/mediaTypes";
type Issue = { field: string; number: number | null; message: string };
export function ImportQuiz({ open = false }: { open?: boolean }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{ quiz: Scenario["quiz"]; duplicate: boolean }>();
  const raw = useRef("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issues, setIssues] = useState<Issue[]>([]);
  async function send(file?: File) {
    if (busy) return;
    setBusy(true);
    setError("");
    setIssues([]);
    try {
      if (file) {
        setPreview(undefined);
        if (file.size > 4194304) return setError("Максимум 4 МиБ");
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
        setError(data.error || "Ошибка импорта");
        setIssues(data.issues ?? []);
        return;
      }
      if (data.id) {
        setPreview(undefined);
        router.push(
          "/admin/topics/" +
            data.id +
            (preview?.quiz.questions.some((q) => q.type !== "text") ? "?mode=fill" : "?tab=questions"),
        );
        return;
      }
      setPreview(data);
    } catch {
      setError("Не удалось прочитать сценарий или получить ответ сервера. Повторите попытку.");
    } finally {
      setBusy(false);
    }
  }
  const quiz = preview?.quiz;
  const counts = new Map<string, number>();
  const key = (value: string) => value.trim().toLowerCase();
  quiz?.questions.forEach((q) => {
    const k = key(q.answer.correct);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  });
  return (
    <details open={open} className="panel mb-5 p-4">
      <summary className="cursor-pointer font-semibold text-[var(--studio-gold)]">Импорт квиза</summary>
      <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(240px,1fr)_2fr]">
        <div className="space-y-4">
          <label
            className="grid cursor-pointer justify-items-center gap-3 rounded-xl border border-dashed border-slate-500 p-6 text-center focus-within:ring-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (busy) return;
              if (e.dataTransfer.files.length === 1) void send(e.dataTransfer.files[0]);
              else {
                setPreview(undefined);
                setError("Выберите один JSON-файл");
              }
            }}
          >
            <FileUp size={28} />
            <strong>Перетащите JSON или выберите файл</strong>
            <span>Версия 1.0 · до 4 МиБ</span>
            <input
              aria-label="Сценарий JSON"
              className="w-full min-w-0 text-sm"
              type="file"
              accept=".json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void send(file);
              }}
            />
          </label>
          <div className="flex flex-wrap gap-4 text-sm underline">
            {[
              ["minimal", "Шаблон"],
              ["example", "Пример"],
              ["quiz-import.v1.0.schema", "Схема"],
            ].map(([file, label]) => (
              <a key={file} download href={"/templates/" + file + ".json"}>
                {label}
              </a>
            ))}
          </div>
        </div>
        <div className="min-w-0 space-y-3 break-words">
          {busy && <p role="status">Обработка…</p>}
          {error && (
            <div role="alert" className="max-h-60 overflow-auto text-red-300">
              <strong>{error}</strong>
              {issues.map((v, i) => (
                <p key={i}>
                  {v.number && "Вопрос №" + v.number + " · "}
                  {v.field} — {v.message}
                </p>
              ))}
            </div>
          )}
          {!quiz && !busy && !error && (
            <p>Проверьте вопросы и ответы перед созданием черновика. Медиа добавляются отдельно.</p>
          )}
          {quiz && (
            <>
              <h3 className="text-lg font-semibold">
                {quiz.title} · {getCategoryDisplayName(quiz.category)}
              </h3>
              <p>{quiz.description}</p>
              <p>
                Вопросов {quiz.questions.length} · Нужно файлов {quiz.questions.filter((q) => q.type !== "text").length}
              </p>
              <div className="max-h-64 overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th>№</th>
                      <th>Тип</th>
                      <th>Вопрос и ответ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quiz.questions.map((q) => (
                      <tr key={q.order} className="border-t border-white/10">
                        <td>{q.order}</td>
                        <td>{MEDIA_TYPE_LABELS[q.type]}</td>
                        <td className="p-2 [overflow-wrap:anywhere]">
                          {q.question && <p>{q.question}</p>}
                          {q.answer.correct}{" "}
                          {(counts.get(key(q.answer.correct)) ?? 0) > 1 && (
                            <span className="text-amber-300"> · Повтор ответа</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.duplicate && (
                <p className="text-amber-300">Совпадение названия или идентификатора. Исходный квиз сохранится.</p>
              )}
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => send()}>
                {preview.duplicate ? "Создать отдельную копию" : "Создать черновик"}
              </button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => setPreview(undefined)}>
                Отмена
              </button>
            </>
          )}
        </div>
      </div>
    </details>
  );
}
