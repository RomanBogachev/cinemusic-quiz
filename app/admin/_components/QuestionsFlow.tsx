"use client";

import { ImageIcon, Music, Plus, Text, Video } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { confirmDiscard } from "./useEditGuard";
import { QuestionForm } from "@/app/admin/_components/QuestionForm";
import { QuestionsTable } from "@/app/admin/_components/LatestQuestionsTable";
import type { ExistingAnswerCandidate } from "@/lib/adminAnswerCandidates";
import { getCategoryBadgeClassName, getCategoryCardClassName, getCategoryDisplayName } from "@/lib/categories";

type AdminCategory = {
  id: string;
  type: string;
  name: string;
};

type AdminTopic = {
  id: string;
  title: string;
  description: string;
  coverImage: string | null;
  quizTypeId: string;
  quizType: AdminCategory;
};

type QuestionsFlowProps = {
  categories: AdminCategory[];
  topics: AdminTopic[];
  existingAnswerCandidates: ExistingAnswerCandidate[];
};

const categoryIcons = {
  photo: ImageIcon,
  video: Video,
  music: Music,
  description: Text
};

const categoryOrder: Record<string, number> = {
  photo: 0,
  video: 1,
  music: 2,
  description: 3
};

export function QuestionsFlow({ categories, topics, existingAnswerCandidates }: QuestionsFlowProps) {
  const topicStepRef = useRef<HTMLElement | null>(null);
  const questionStepRef = useRef<HTMLElement | null>(null);
  const sortedCategories = useMemo(
    () => [...categories].sort((left, right) => (categoryOrder[left.type] ?? 99) - (categoryOrder[right.type] ?? 99)),
    [categories]
  );
  const [selectedCategoryType, setSelectedCategoryType] = useState<string>("");
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [formVersion, setFormVersion] = useState(0);
  const [questionsRefreshKey, setQuestionsRefreshKey] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const selectedCategory = sortedCategories.find((category) => category.type === selectedCategoryType);
  const filteredTopics = useMemo(
    () => topics.filter((topic) => topic.quizType.type === selectedCategoryType),
    [selectedCategoryType, topics]
  );
  const selectedTopic = filteredTopics.find((topic) => topic.id === selectedTopicId);

  function scrollToStep(ref: React.RefObject<HTMLElement | null>) {
    window.requestAnimationFrame(() => {
      ref.current?.scrollIntoView({ behavior: "smooth", block: "start", inline: "nearest" });
    });
  }

  function selectCategory(type: string) {
    if (type === selectedCategoryType) return scrollToStep(topicStepRef);
    if (questionStepRef.current?.querySelector('form[data-dirty="true"]') && !confirmDiscard()) return;
    setSelectedCategoryType(type);
    setSelectedTopicId("");
    setSuccessMessage(null);
    setFormVersion((value) => value + 1);
    scrollToStep(topicStepRef);
  }

  function selectTopic(topicId: string) {
    if (topicId === selectedTopicId) return scrollToStep(questionStepRef);
    if (questionStepRef.current?.querySelector('form[data-dirty="true"]') && !confirmDiscard()) return;
    setSelectedTopicId(topicId);
    setSuccessMessage(null);
    setFormVersion((value) => value + 1);
    scrollToStep(questionStepRef);
  }

  return (
    <div className="grid gap-6">
      <section className="grid gap-3 rounded-[30px] border border-white/70 bg-white/[0.82] p-4 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.80)] backdrop-blur md:p-5">
        <div>
          <div className="mb-1 inline-flex rounded-full border border-black/[0.06] bg-black/[0.04] px-2.5 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-muted">Шаг 1</div>
          <h2 className="text-xl font-extrabold tracking-[-0.03em] text-foreground">Выберите тип вопроса</h2>
          <p className="mt-1 text-sm text-muted">Категория определяет формат задания.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {sortedCategories.map((category) => {
            const Icon = categoryIcons[category.type as keyof typeof categoryIcons] ?? ImageIcon;
            const selected = selectedCategoryType === category.type;
            return (
              <button
                key={category.id}
                type="button"
                className={`group relative overflow-hidden rounded-[24px] border p-4 text-left shadow-[0_12px_38px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.72)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_62px_rgba(15,23,42,0.13)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 ${getCategoryCardClassName(category.type)} ${selected ? "ring-4 ring-primary/25 shadow-[0_22px_62px_rgba(15,23,42,0.14)]" : ""}`}
                onClick={() => selectCategory(category.type)}
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-current opacity-20" />
                <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl border ${getCategoryBadgeClassName(category.type)}`}>
                  <Icon size={21} />
                </div>
                <div className="text-2xl font-extrabold tracking-[-0.04em] text-foreground">{getCategoryDisplayName(category.type)}</div>
                <div className={`mt-3 inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryBadgeClassName(category.type)}`}>
                  {selected ? "Выбрано" : "Выбрать"}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {selectedCategory && (
        <section ref={topicStepRef} className="grid scroll-mt-28 gap-3 rounded-[30px] border border-white/70 bg-white/[0.82] p-4 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.80)] backdrop-blur md:p-5">
          <div className="flex flex-col justify-between gap-2 md:flex-row md:items-end">
            <div>
              <div className="mb-1 inline-flex rounded-full border border-black/[0.06] bg-black/[0.04] px-2.5 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-muted">Шаг 2</div>
              <h2 className="text-xl font-extrabold tracking-[-0.03em] text-foreground">Выберите квиз</h2>
              <p className="mt-1 text-sm text-muted">Показаны только квизы категории «{getCategoryDisplayName(selectedCategory.type)}».</p>
            </div>
            <Link
              href="/admin/topics/new"
              className="btn border border-emerald-500 bg-emerald-600 text-white shadow-[0_10px_28px_rgba(16,185,129,0.22)] hover:bg-emerald-700 focus-visible:ring-4 focus-visible:ring-emerald-300/45"
            >
              <Plus size={17} />
              Создать квиз
            </Link>
          </div>

          {filteredTopics.length === 0 ? (
            <div className="apple-card p-5 text-sm text-muted">
              В этой категории пока нет квизов. Нажмите «Создать квиз», чтобы добавить первый.
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {filteredTopics.map((topic) => {
                const selected = selectedTopicId === topic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    className={`flex gap-3 rounded-[24px] border p-4 text-left shadow-[0_12px_38px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.72)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_62px_rgba(15,23,42,0.13)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 ${getCategoryCardClassName(topic.quizType.type)} ${selected ? "ring-4 ring-primary/25 shadow-[0_22px_62px_rgba(15,23,42,0.14)]" : ""}`}
                    onClick={() => selectTopic(topic.id)}
                  >
                    {topic.coverImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={topic.coverImage} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-contain shadow-soft" />
                    ) : (
                      <div className={`h-16 w-16 shrink-0 rounded-2xl border ${getCategoryBadgeClassName(topic.quizType.type)}`} />
                    )}
                    <div className="min-w-0">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryBadgeClassName(topic.quizType.type)}`}>
                        {getCategoryDisplayName(topic.quizType.type)}
                      </span>
                      <div className="mt-1 truncate text-lg font-bold tracking-[-0.03em] text-foreground">{topic.title}</div>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted">{topic.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {selectedTopic && (
        <section ref={questionStepRef} className="grid scroll-mt-28 gap-5">
          <div className="rounded-[30px] border border-white/70 bg-white/[0.82] p-4 shadow-[0_18px_60px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.80)] backdrop-blur md:p-5">
            <div className="mb-1 inline-flex rounded-full border border-black/[0.06] bg-black/[0.04] px-2.5 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-muted">Шаг 3</div>
            <h2 className="text-xl font-extrabold tracking-[-0.03em] text-foreground">Добавьте вопрос</h2>
            <p className="mt-1 text-sm text-muted">Квиз и тип вопроса зафиксированы. После сохранения форма очистится для следующего вопроса.</p>
          </div>
          {successMessage && <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700">{successMessage}</div>}
          <QuestionForm
            key={`${selectedTopic.id}-${formVersion}`}
            topics={[selectedTopic]}
            lockedTopicId={selectedTopic.id}
            existingAnswerCandidates={existingAnswerCandidates}
            onSaved={() => {
              setSuccessMessage("Вопрос сохранён.");
              setQuestionsRefreshKey((value) => value + 1);
              setFormVersion((value) => value + 1);
            }}
          />
          <QuestionsTable
            key={selectedTopic.id}
            topicId={selectedTopic.id}
            refreshKey={questionsRefreshKey}
            title="Вопросы выбранного квиза"
            description={`Список вопросов квиза «${selectedTopic.title}».`}
          />
        </section>
      )}
    </div>
  );
}
