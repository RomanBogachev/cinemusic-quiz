"use client";

import type { QuizType, TopicCard } from "@prisma/client";
import { useEditGuard } from "./useEditGuard";
import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MediaUploadField } from "@/components/MediaUploadField";
import { CATEGORY_META, getCategoryBadgeClassName, getCategoryCardClassName, getCategoryDisplayName } from "@/lib/categories";

type TopicFormProps = {
  quizTypes: QuizType[];
  topic?: TopicCard;
};

export function TopicForm({ quizTypes, topic }: TopicFormProps) {
  const router = useRouter();
  const { mark, changed } = useEditGuard();
  const [upload, setUpload] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const isEditing = Boolean(topic);
  const [title, setTitle] = useState(topic?.title ?? "");
  const [description, setDescription] = useState(topic?.description ?? "");
  const categories = CATEGORY_META.flatMap((meta) => quizTypes.filter((type) => type.type === meta.type));
  const [quizTypeId, setQuizTypeId] = useState(topic?.quizTypeId ?? categories[0]?.id ?? "");
  const [coverImage, setCoverImage] = useState(topic?.coverImage ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const selectedQuizType = quizTypes.find((item) => item.id === quizTypeId);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || upload.loading || upload.error) return;
    setLoading(true);
    setError(null);
    const payload = isEditing
      ? { expectedUpdatedAt: topic?.updatedAt.toISOString(), title, description, coverImage: coverImage || null }
      : { title, description, quizTypeId, coverImage: coverImage || null };
    try {
      const response = await fetch(topic ? `/api/topics/${topic.id}` : "/api/topics", {
        method: topic ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { id?: string; error?: string };
      setLoading(false);
      if (!response.ok || !result.id) {
        setError(result.error ?? "Не удалось сохранить");
        return;
      }
      mark(false);
      router.push(`/admin/topics/${result.id}`);
      router.refresh();
    } catch {
      setError("Нет ответа сервера. Правки сохранены в форме.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      data-dirty={changed}
      onChangeCapture={() => mark()}
      onSubmit={submit}
      className="w-full rounded-[30px] border border-white/70 bg-white/[0.90] p-4 shadow-[0_18px_58px_rgba(15,23,42,0.11),inset_0_1px_0_rgba(255,255,255,0.82)] backdrop-blur md:p-6"
    >
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid content-start gap-4 rounded-[24px] border border-black/[0.06] bg-slate-50/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] md:p-5">
          <label>
            <span className="mb-1.5 block text-xs font-semibold text-muted">Название</span>
            <input
              className="input text-sm"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-semibold text-muted">Описание</span>
            <textarea
              aria-label="Описание"
              className="input min-h-28 text-sm"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
            />
          </label>
          {!isEditing && (
            <label>
              <span className="mb-1.5 block text-xs font-semibold text-muted">Категория</span>
              <select
                aria-label="Категория"
                className="input text-sm"
                value={quizTypeId}
                onChange={(event) => setQuizTypeId(event.target.value)}
                required
              >
                {categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {getCategoryDisplayName(item.type)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isEditing && selectedQuizType && (
            <div
              className={`rounded-2xl border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] ${getCategoryCardClassName(selectedQuizType.type)}`}
            >
              <div className="mb-2 text-xs font-semibold text-muted">Категория квиза</div>
              <span
                className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryBadgeClassName(selectedQuizType.type)}`}
              >
                {getCategoryDisplayName(selectedQuizType.type)}
              </span>
            </div>
          )}
          {isEditing && !selectedQuizType && (
            <div className="rounded-2xl border border-black/[0.06] bg-black/[0.03] p-3 text-sm text-muted">
              Категория не задана
            </div>
          )}
        </div>
        <div className="grid content-start gap-3 rounded-[24px] border border-black/[0.06] bg-slate-950/[0.035] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.70)] md:p-5">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-muted">Обложка</span>
            <MediaUploadField
              kind="cover"
              value={coverImage}
              onUploadStateChange={setUpload}
              onChange={(path) => {
                mark();
                setCoverImage(path);
              }}
            />
          </div>
          <p className="text-xs leading-5 text-muted">
            Квадратная обложка 1:1. При загрузке выберите область для карточки квиза.
          </p>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      <div className="mt-5 flex justify-end border-t border-black/[0.06] pt-4">
        <button
          type="submit"
          className="btn btn-primary w-full sm:w-auto"
          disabled={loading || upload.loading || !!upload.error}
        >
          <Save size={18} />
          {loading ? "Сохраняю..." : "Сохранить"}
        </button>
      </div>
    </form>
  );
}
