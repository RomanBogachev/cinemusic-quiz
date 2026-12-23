"use client";
import { useState } from "react";
import { editorial } from "@/lib/scenario";
export function Brief({ value, text, compact = false }: { value: unknown; text: boolean; compact?: boolean }) {
  const [copy, setCopy] = useState("");
  const result = editorial.safeParse(value ?? {});
  if (!result.success) return <p role="alert">Некорректные данные описания. Проверьте исходный сценарий.</p>;
  const meta = result.data;
  const media = meta.media;
  return (
    <>
      {compact && (
        <div className="panel mb-3 grid gap-2 p-3">
          <div className="text-sm text-muted">
            {[meta.source?.title, meta.source?.originalTitle, meta.source?.year].filter(Boolean).join(" · ")}
          </div>
          <strong className="text-primary">Описание фрагмента</strong>
          <p>{media?.description || "Описание не задано"}</p>
          {media?.recommendedDurationSeconds && (
            <small>Рекомендуемая длительность · {media.recommendedDurationSeconds} с</small>
          )}
          {meta.adminNotes && <p>{meta.adminNotes}</p>}
        </div>
      )}
      <details open={compact || !!value} className="my-4 rounded-2xl border border-amber-700/25 p-4">
        <summary className="cursor-pointer font-bold">
          {compact ? "Поисковые запросы" : "Описание фрагмента для поиска"}
        </summary>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className={compact ? "hidden" : "contents"}>
            <label>
              Сложность
              <select className="input" name="difficulty" defaultValue={meta.difficulty}>
                <option value="">Не указана</option>
                <option value="easy">Легко</option>
                <option value="medium">Средне</option>
                <option value="hard">Сложно</option>
              </select>
            </label>
            {Object.entries({
              title: "Источник",
              originalTitle: "Оригинальное название",
              year: "Год",
              performer: "Исполнитель",
              composer: "Композитор",
            }).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  className="input"
                  name={k}
                  defaultValue={meta.source?.[k as keyof typeof meta.source]}
                  type={k === "year" ? "number" : "text"}
                />
              </label>
            ))}
          </div>
          {!text && (
            <>
              <div className={compact ? "hidden" : "contents"}>
                <label>
                  Описание сцены
                  <textarea className="input" name="description" defaultValue={media?.description} />
                </label>
                <label>
                  Длительность, с
                  <input
                    className="input"
                    type="number"
                    step="any"
                    name="duration"
                    defaultValue={media?.recommendedDurationSeconds}
                  />
                </label>
                <label className="md:col-span-2">
                  Запросы по одному на строку
                  <textarea className="input" name="queries" defaultValue={media?.searchQueries?.join("\n")} />
                </label>
              </div>
              {!media?.searchQueries?.length && compact && <p>Запросы можно добавить во вкладке «Вопросы».</p>}
              {media?.searchQueries?.map((q, i) => (
                <div key={i} className="break-words">
                  {q}
                  <div className="flex flex-wrap gap-3 text-sm text-primary">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(q);
                          setCopy("Запрос скопирован");
                        } catch {
                          setCopy("Выделите запрос и скопируйте вручную");
                        }
                      }}
                    >
                      Копировать
                    </button>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={"https://www.youtube.com/results?search_query=" + encodeURIComponent(q)}
                    >
                      YouTube
                    </a>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={"https://www.google.com/search?q=" + encodeURIComponent(q)}
                    >
                      Веб-поиск
                    </a>
                  </div>
                </div>
              ))}
            </>
          )}
          <label hidden={compact}>
            Заметки
            <textarea name="notes" className="input" defaultValue={meta.adminNotes} />
          </label>
        </div>
        <span role="status">{copy}</span>
      </details>
    </>
  );
}
export function readBrief(form: HTMLFormElement, text: boolean) {
  const fd = new FormData(form);
  if (!fd.has("difficulty")) return undefined; // Preserve unsupported existing metadata.
  const get = (k: string) => fd.get(k)?.toString().trim() || undefined;
  const num = (k: string) => (get(k) ? Number(get(k)) : undefined);
  return {
    difficulty: get("difficulty"),
    adminNotes: get("notes"),
    source: {
      title: get("title"),
      originalTitle: get("originalTitle"),
      year: num("year"),
      performer: get("performer"),
      composer: get("composer"),
    },
    media: text
      ? undefined
      : {
          description: get("description"),
          recommendedDurationSeconds: num("duration"),
          searchQueries: get("queries")
            ?.split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        },
  };
}
