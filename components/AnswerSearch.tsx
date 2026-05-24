"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { getCategoryDisplayName } from "@/lib/categories";

export type AnswerSearchItem = {
  answer: string;
  topics: {
    id: string;
    title: string;
    categoryType: string;
  }[];
};

type AnswerSearchProps = {
  items: AnswerSearchItem[];
};

export function AnswerSearch({ items }: AnswerSearchProps) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!normalizedQuery) return [];
    return items.filter((item) => item.answer.toLowerCase().includes(normalizedQuery)).slice(0, 20);
  }, [items, normalizedQuery]);

  return (
    <div className="mx-auto mt-8 w-full max-w-3xl text-left">
      <label className="block">
        <span className="sr-only">Поиск по ответам</span>
        <input
          className="w-full rounded-full border border-amber-100/18 bg-black/50 px-5 py-3 text-base font-semibold text-white shadow-[0_18px_70px_rgba(0,0,0,0.32)] outline-none backdrop-blur-xl transition placeholder:text-amber-50/42 focus:border-amber-200/45 focus:ring-4 focus:ring-amber-200/14"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти ответ..."
        />
      </label>
      <div className="mt-3 min-h-7">
        {!normalizedQuery && <p className="px-2 text-sm text-amber-50/56">Введите название ответа, чтобы увидеть темы, где он встречается.</p>}
        {normalizedQuery && results.length === 0 && <p className="px-2 text-sm text-amber-50/70">Ничего не найдено</p>}
        {results.length > 0 && (
          <div className="overflow-hidden rounded-3xl border border-amber-100/16 bg-black/58 shadow-[0_24px_80px_rgba(0,0,0,0.38)] backdrop-blur-xl">
            {results.map((item) => (
              <div key={item.answer} className="border-b border-white/8 p-4 last:border-b-0">
                <div className="text-base font-extrabold tracking-[-0.02em] text-white">{item.answer}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.topics.map((topic) => (
                    <Link
                      key={topic.id}
                      href={`/topic/${topic.id}`}
                      className="rounded-full border border-amber-100/18 bg-white/8 px-3 py-1.5 text-xs font-bold text-amber-50/86 transition hover:border-amber-200/40 hover:bg-amber-200/12 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/20"
                    >
                      {topic.title}
                      <span className="ml-2 text-amber-200/72">{getCategoryDisplayName(topic.categoryType)}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
