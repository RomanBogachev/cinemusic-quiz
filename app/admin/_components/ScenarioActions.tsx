"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Scenario } from "@/lib/scenario";
const api = "/api/admin/scenarios";
export function ImportQuiz() {
  const router = useRouter();
  const [preview, setPreview] = useState<{ quiz: Scenario["quiz"]; duplicate: boolean }>();
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(input: string, action: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(api + "?action=" + action, {
        method: "POST",
        body: input,
        headers: { "Content-Type": "application/json" },
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      if (data.id) {
        router.push("/admin/topics/" + data.id);
        router.refresh();
      } else {
        setPreview(data);
        setRaw(input);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка импорта");
    } finally {
      setBusy(false);
    }
  }
  const quiz = preview?.quiz;
  return (
    <details className="mb-4 rounded-2xl bg-slate-950 p-4 text-amber-50">
      <summary className="cursor-pointer font-bold text-[#d9b875]">Импорт квиза</summary>
      <div className="my-4 flex flex-wrap gap-4">
        <a download href="/templates/minimal.json">
          Шаблон JSON ↓
        </a>
        <a download href="/templates/example.json">
          Пример ↓
        </a>
      </div>
      <input
        aria-label="Сценарий JSON"
        type="file"
        accept=".json"
        disabled={busy}
        className="max-w-full"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          setPreview(undefined);
          setError("");
          if (!f) return;
          if (f.size > 4194304) return setError("Максимум 4 МиБ");
          await send(await f.text(), "preview");
        }}
      />
      {busy && <p>Обработка…</p>}
      {error && <p role="alert">{error}</p>}
      {quiz && (
        <div className="mt-4 space-y-3 break-words">
          <b>
            {quiz.title} · {quiz.category}
          </b>
          <p>{quiz.description}</p>
          <p>
            {quiz.questions.length} вопросов · {Array.from(new Set(quiz.questions.map((q) => q.type))).join(", ")} ·
            нужно файлов {quiz.questions.filter((q) => q.type !== "text").length}
          </p>
          {preview.duplicate && <p>Совпадение названия или идентификатора. Исходная тема сохранится.</p>}
          <button
            disabled={busy}
            className="btn btn-primary"
            onClick={() => send(raw, preview.duplicate ? "copy" : "create")}
          >
            {preview.duplicate ? "Создать отдельную копию" : "Создать черновик"}
          </button>{" "}
          <button disabled={busy} onClick={() => setPreview(undefined)}>
            Отмена
          </button>
        </div>
      )}
    </details>
  );
}
export function Publish({ id, published }: { id: string; published: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  return (
    <div>
      <button
        className="btn btn-primary"
        onClick={async () => {
          const r = await fetch(api + "/" + id, { method: "PATCH", body: JSON.stringify({ published: !published }) });
          setError(r.ok ? "" : (await r.json()).error);
          router.refresh();
        }}
      >
        {published ? "Снять с публикации" : "Опубликовать"}
      </button>
      <p role="alert">{error}</p>
    </div>
  );
}
