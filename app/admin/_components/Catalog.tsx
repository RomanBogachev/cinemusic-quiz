"use client";

import { useRef } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Download, Pencil, Search } from "lucide-react";
import Link from "next/link";
import { CATEGORY_META, getCategoryDisplayName } from "@/lib/categories";
import type { CatalogItem } from "@/lib/adminCatalog";
import { DeleteButton } from "./DeleteButton";

const filters = [
  ["all", "Все статусы"],
  ["live", "Опубликованные"],
  ["draft", "Все черновики"],
  ["working", "В процессе"],
  ["ready", "Готовы к публикации"],
  ["missing", "Требуют проверки"],
  ["files", "Без медиа"],
];
const pageSize = 20;

function matches(t: CatalogItem, filter: string) {
  switch (filter) {
    case "live":
      return t.published;
    case "draft":
      return !t.published;
    case "working":
      return !t.published && !t.valid && t.complete > 0;
    case "ready":
      return !t.published && t.valid;
    case "missing":
      return !t.valid;
    case "files":
      return t.missing > 0;
    default:
      return true;
  }
}
function status(t: CatalogItem) {
  if (t.published) return t.valid ? "Опубликован" : "Опубликован · проверить";
  return t.valid
    ? "Готов к публикации"
    : t.complete === t.total && t.total
      ? "Проверить квиз"
      : t.complete
        ? "В процессе"
        : "Черновик";
}
const progress = (t: CatalogItem) => (t.total ? t.complete / t.total : 0);
const date = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  timeZone: "Europe/Moscow",
});

export function Catalog({
  topics,
  recent = false,
}: {
  topics: CatalogItem[];
  recent?: boolean;
}) {
  const params = useSearchParams();
  const searchField = useRef<HTMLInputElement>(null);
  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const filter = params.get("filter") || "all";
  const sort = params.get("sort") || "changed";
  const matchesSearch = search.toLowerCase().trim();
  const result = recent
    ? topics
    : topics.filter(
        (t) =>
          matches(t, filter) &&
          (!category || category === t.category) &&
          t.title.toLowerCase().includes(matchesSearch),
      );
  if (!recent && sort === "title")
    result.sort((a, b) => a.title.localeCompare(b.title, "ru"));
  if (!recent && sort === "progress")
    result.sort((a, b) => progress(a) - progress(b));
  const pages = Math.max(1, Math.ceil(result.length / pageSize));
  const page = Math.min(
    pages,
    Math.max(1, parseInt(params.get("page") || "1", 10) || 1),
  );
  function update(key: string, value: string) {
    const query = new URLSearchParams(location.search);
    if (value) query.set(key, value);
    else query.delete(key);
    if (key !== "page") query.delete("page");
    window.history.replaceState(null, "", location.pathname + "?" + query);
  }
  return (
    <>
      {!recent && (
        <div className="studio-filters">
          <label className="relative">
            <Search className="absolute left-3 top-3 text-muted" size={17} />
            <input
              aria-label="Поиск квиза"
              className="input"
              type="search"
              ref={searchField}
              defaultValue={search}
              placeholder="Найти квиз…"
              onChange={(event) => update("search", event.currentTarget.value)}
            />
          </label>
          <select
            aria-label="Категория"
            className="input"
            value={category}
            onChange={(e) => update("category", e.target.value)}
          >
            <option value="">Все категории</option>
            {CATEGORY_META.map((c) => (
              <option key={c.type} value={c.type}>
                {c.displayName} ·{" "}
                {topics.filter((t) => t.category === c.type).length}
              </option>
            ))}
          </select>
          <select
            aria-label="Статус"
            className="input"
            value={filter}
            onChange={(e) => update("filter", e.target.value)}
          >
            {filters.map(([k, label]) => (
              <option key={k} value={k}>
                {label} · {topics.filter((t) => matches(t, k)).length}
              </option>
            ))}
          </select>
          <select
            aria-label="Сортировка"
            className="input"
            value={sort}
            onChange={(e) => update("sort", e.target.value)}
          >
            <option value="changed">По изменению</option>
            <option value="title">По названию</option>
            <option value="progress">Меньше готовых</option>
          </select>
        </div>
      )}
      {!result.length ? (
        <div className="panel p-5">
          {topics.length ? (
            <>
              <p>Квизы не найдены</p>
              <button
                className="studio-link"
                onClick={() => {
                  if (searchField.current) searchField.current.value = "";
                  window.history.replaceState(null, "", location.pathname);
                }}
              >
                Сбросить фильтры
              </button>
            </>
          ) : (
            <Link className="studio-link" href="/admin/topics/new">
              Создать первый квиз <ArrowRight size={16} />
            </Link>
          )}
        </div>
      ) : (
        <div className="panel">
          <table className="studio-table">
            <thead>
              <tr>
                <th>Квиз</th>
                <th>Готово</th>
                <th>Статус</th>
                <th>Изменён</th>
                <th>
                  <span className="sr-only">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.slice((page - 1) * pageSize, page * pageSize).map((t) => {
                const href = "/admin/topics/" + t.id;
                return (
                  <tr key={t.id}>
                    <td>
                      <Link href={href} className="flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          loading="lazy"
                          src={
                            t.coverImage || "/formats/" + t.category + ".webp"
                          }
                          alt=""
                        />
                        <div>
                          <strong title={t.description}>{t.title}</strong>
                          <small>{getCategoryDisplayName(t.category)}</small>
                        </div>
                      </Link>
                    </td>
                    <td>
                      <span className="tabular-nums">
                        {t.complete} / {t.total}
                      </span>
                      <progress
                        aria-label="Готовность"
                        value={t.complete}
                        max={t.total || 1}
                      />
                      {!!t.missing && (
                        <Link
                          className="studio-link"
                          href={href + "?mode=fill"}
                        >
                          Без медиа · {t.missing}
                        </Link>
                      )}
                    </td>
                    <td>
                      <span className="studio-state" data-valid={t.valid}>
                        {status(t)}
                      </span>
                    </td>
                    <td className="text-muted">{date.format(t.changed)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={href}
                          title="Редактировать"
                          aria-label={"Редактировать " + t.title}
                        >
                          {recent ? (
                            <ArrowRight size={18} />
                          ) : (
                            <Pencil size={16} />
                          )}
                        </Link>
                        {!recent && (
                          <>
                            {!!t.total && (
                              <a
                                href={"/api/admin/scenarios/" + t.id}
                                download
                                title="Экспорт сценария"
                                aria-label={"Экспорт " + t.title}
                              >
                                <Download size={17} />
                              </a>
                            )}
                            <DeleteButton
                              iconOnly
                              endpoint={"/api/topics/" + t.id}
                              confirmText={`Удалить квиз «${t.title}» без восстановления? Вместе с ним будут удалены вопросы (${t.total}).`}
                            />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!recent && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted">
          <span className="mr-auto" role="status">
            Найдено квизов · {result.length}
          </span>
          {pages > 1 && (
            <>
              <button
                className="btn"
                onClick={() => update("page", String(page - 1))}
                disabled={page <= 1}
              >
                Назад
              </button>
              {page} / {pages}
              <button
                className="btn"
                onClick={() => update("page", String(page + 1))}
                disabled={page >= pages}
              >
                Далее
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
