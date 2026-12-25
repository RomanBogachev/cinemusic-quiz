"use client";

import { useEditGuard } from "./useEditGuard";
import { contentNotes } from "@/lib/contentNotes";
import type { Question } from "@prisma/client";
import { LoaderCircle, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DescriptionPreview } from "@/components/DescriptionPreview";
import { DESCRIPTION_LIMIT, descriptionLength, descriptionProblem } from "@/lib/description";
import { VideoPreview } from "./VideoPreview";
import { StudioDialog } from "@/components/StudioDialog";
import { AudioWaveformEditor } from "@/components/AudioWaveformEditor";
import { MediaUploadField } from "@/components/MediaUploadField";
import { VideoTrimmer } from "@/components/admin/video/VideoTrimmer";
import type { ExistingAnswerCandidate } from "@/lib/adminAnswerCandidates";
import { getCategoryBadgeClassName, getCategoryCardClassName, getCategoryDisplayName } from "@/lib/categories";
import { getMediaTypeDescription, getMediaTypeFromQuizType, MEDIA_TYPE_LABELS } from "@/lib/mediaTypes";
import type { QuestionMediaType } from "@/lib/types";

type TopicWithQuizType = {
  id: string;
  title: string;
  description: string;
  quizTypeId: string;
  quizType: {
    id?: string;
    type: string;
    name?: string;
  };
};

export type DraftPreview = { open: () => void; disabled: boolean };

type QuestionFormProps = {
  order?: { position: number; total: number };
  onDraftPreview?: (preview: DraftPreview | null) => void;
  topics: TopicWithQuizType[];
  question?: Question;
  initialTopicId?: string;
  lockedTopicId?: string;
  existingAnswerCandidates?: ExistingAnswerCandidate[];
  workspace?: "edit" | "fill";
  pending?: boolean;
  onSaved?: (payload: { id?: string; topicCardId?: string; ready?: boolean }, advance?: boolean) => void;
};

function normalizeAnswer(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'`.,!?;:()[\]{}<>/\\|_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export function QuestionForm({
  topics,
  question,
  initialTopicId,
  lockedTopicId,
  existingAnswerCandidates = [],
  onSaved,
  onDraftPreview,
  order,
  workspace,
  pending,
}: QuestionFormProps) {
  const router = useRouter();
  const { mark, changed } = useEditGuard();
  const version = question?.updatedAt.toISOString();
  const submitting = useRef(false);
  const notesId = useId();
  const answerInputId = useId();
  const [topicCardId, setTopicCardId] = useState(
    lockedTopicId ?? question?.topicCardId ?? initialTopicId ?? topics[0]?.id ?? "",
  );
  const selectedTopic = useMemo(() => topics.find((topic) => topic.id === topicCardId), [topics, topicCardId]);
  const expectedMediaType = selectedTopic ? getMediaTypeFromQuizType(selectedTopic.quizType.type) : "image";
  const [mediaType, setMediaType] = useState<QuestionMediaType>(
    (question?.mediaType as QuestionMediaType | undefined) ?? expectedMediaType,
  );
  const isDescription = expectedMediaType === "text";
  const [description, setDescription] = useState(question?.title ?? "");
  const length = descriptionLength(description);
  const descriptionError = isDescription ? descriptionProblem(description) : null;
  const hintId = useId();
  const [answer, setAnswer] = useState(question?.answer ?? "");
  const [mediaFilePath, setMediaFilePath] = useState(question?.mediaFilePath ?? "");
  const [audioStart, setAudioStart] = useState(question?.audioStart?.toString() ?? "0");
  const [audioDuration, setAudioDuration] = useState<number>();
  const [audioInfo, setAudioInfo] = useState<{
    hasSource: boolean;
    needsGeneration: boolean;
    duration: number | null;
  } | null>();
  const originalAudioId = question?.mediaType === "audio" && question.mediaFilePath ? question.id : undefined;
  useEffect(() => {
    if (!originalAudioId) return;
    const controller = new AbortController();
    setAudioInfo(undefined);
    fetch("/api/audio/segments?questionId=" + encodeURIComponent(originalAudioId), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const info = await response.json();
        if (!controller.signal.aborted) setAudioInfo(info);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAudioInfo(null);
      });
    return () => controller.abort();
  }, [originalAudioId, version]);
  const [localPreviewSrc, setLocalPreviewSrc] = useState<string | null>(null);
  const [uploadState, setUploadState] = useState<{ loading: boolean; error: string | null }>({
    loading: false,
    error: null,
  });
  const [videoMuted, setVideoMuted] = useState(question?.videoMuted ?? false);
  const [videoUnmuteOnAnswer, setVideoUnmuteOnAnswer] = useState(question?.videoUnmuteOnAnswer ?? false);
  const soundHint = useId();
  const [previewOpen, setPreviewOpen] = useState(false);
  const timeline = useRef<HTMLDivElement>(null);
  const initialRange = useRef<{ start: number; end: number }>();
  const [videoStart, setVideoStart] = useState(question?.videoStart?.toString() ?? "0");
  const [videoEnd, setVideoEnd] = useState(question?.videoEnd?.toString() ?? "10");
  const [position, setPosition] = useState(String(order?.position ?? ""));
  const [videoReady, setVideoReady] = useState(mediaType !== "video" || !mediaFilePath);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [answerFocused, setAnswerFocused] = useState(false);

  const uploadKind = mediaType === "image" ? "image" : mediaType === "audio" ? "audio" : "video";
  const mediaMismatch = Boolean(
    mediaType !== "text" &&
    question &&
    selectedTopic &&
    question.topicCardId === topicCardId &&
    question.mediaType !== expectedMediaType,
  );
  const isAudio = mediaType === "audio";
  const originalSource = isAudio && !!originalAudioId && mediaFilePath === question?.mediaFilePath;
  const checking = originalSource && audioInfo === undefined;
  const clipsOnly = isAudio && !mediaFilePath && question?.mediaFilePath == null &&
    !!(question?.audioOnePath && question.audioThreePath && question.audioFivePath && question.audioTenPath);
  const missingSource = clipsOnly || (originalSource && audioInfo?.hasSource === false);
  const audioEditorSrc = isAudio && !checking && !missingSource
    ? localPreviewSrc ?? mediaFilePath.replace(/^\/uploads\/audio\//, "/api/admin/audio/legacy/")
    : "";
  const changedAudio = isAudio && !!mediaFilePath && (!originalSource || Number(audioStart) !== (question?.audioStart ?? 0));
  const duration = (originalSource && audioInfo?.duration) || audioDuration;
  const tooLate = !!audioEditorSrc && duration != null && Number(audioStart) + 10 > duration;
  const generating = !!audioEditorSrc && !tooLate && (changedAudio || audioInfo?.needsGeneration);
  const similarAnswers = useMemo(() => {
    const normalizedAnswer = normalizeAnswer(answer);
    if (normalizedAnswer.length < 3) return [];

    const answerWords = normalizedAnswer.split(" ").filter((word) => word.length >= 2);

    return existingAnswerCandidates
      .filter((candidate) => candidate.id !== question?.id)
      .filter((candidate) => {
        const normalizedCandidate = normalizeAnswer(candidate.answer);
        if (!normalizedCandidate) return false;
        return (
          normalizedCandidate.includes(normalizedAnswer) ||
          normalizedAnswer.includes(normalizedCandidate) ||
          (answerWords.length > 0 && answerWords.every((word) => normalizedCandidate.includes(word)))
        );
      })
      .slice(0, 8);
  }, [answer, existingAnswerCandidates, question?.id]);

  useEffect(() => {
    if (question?.mediaType !== "text" && (!question || question.topicCardId !== topicCardId)) {
      setMediaType(expectedMediaType);
    }
  }, [expectedMediaType, question, topicCardId]);

  useEffect(() => {
    setVideoReady(mediaType !== "video" || !mediaFilePath);
  }, [localPreviewSrc, mediaType, mediaFilePath]);

  const hasVideo = mediaType === "video" && !!mediaFilePath;
  const previewDisabled = !!descriptionError || (hasVideo && !videoReady) || uploadState.loading || loading || !!pending;
  function openPreview() {
    timeline.current?.querySelectorAll("video").forEach((video) => video.pause());
    setPreviewOpen(true);
  }

  // Keep the workspace's single preview entry point without navigating away from a draft.
  useEffect(() => {
    if (!onDraftPreview || !(hasVideo || isDescription) || !changed) return;
    onDraftPreview({ open: openPreview, disabled: previewDisabled });
    return () => onDraftPreview(null);
  }, [onDraftPreview, hasVideo, isDescription, changed, previewDisabled]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (descriptionError) return;
    if (mediaType === "video" && mediaFilePath && !videoReady) {
      setError("Дождитесь загрузки видео и таймлайна перед сохранением.");
      return;
    }
    if (uploadState.loading) {
      setError("Дождитесь завершения загрузки файла перед сохранением вопроса.");
      return;
    }
    if (uploadState.error && !isDescription) {
      setError(uploadState.error);
      return;
    }

    if (loading || pending || submitting.current || checking) return;
    if (changedAudio && (duration == null || tooLate)) {
      setError(tooLate ? "Выберите начало не менее чем за 10 секунд до конца." : "Дождитесь загрузки таймлайна.");
      return;
    }
    // Metadata loading rounds the timeline to milliseconds. Keep exact stored bounds
    // when the user has not moved the handles, avoiding an unnecessary video trim.
    const preserveRange = hasVideo && mediaFilePath === question?.mediaFilePath &&
      question.videoStart != null && question.videoEnd != null &&
      Number(videoStart) === initialRange.current?.start && Number(videoEnd) === initialRange.current?.end;
    const advance = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "next";
    if (advance && mediaType !== "text" && !mediaFilePath && !clipsOnly) {
      setError("Добавьте файл или пропустите вопрос.");
      return;
    }
    submitting.current = true;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(question ? `/api/questions/${question.id}` : "/api/questions", {
        method: question ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt: version,
          topicCardId,
          title: isDescription ? description : mediaType === "text" ? new FormData(event.currentTarget).get("prompt") : undefined,
          metadata: { notes: new FormData(event.currentTarget).get("notes") },
          answer,
          mediaType,
          mediaFilePath: isDescription ? null : mediaFilePath || null,
          sortOrder: isDescription
            ? order && Number(position) !== order.position ? Number(position) : undefined
            : question?.sortOrder ?? 0,
          audioStart: isAudio ? (missingSource ? question?.audioStart : Number(audioStart)) : null,
          audioEnd: isAudio ? undefined : null,
          videoStart: preserveRange ? question.videoStart : mediaType === "video" ? videoStart : null,
          videoEnd: preserveRange ? question.videoEnd : mediaType === "video" ? videoEnd : null,
          ...(mediaType === "video" && { videoMuted, videoUnmuteOnAnswer }),
        }),
      });
      const payload = (await response.json()) as { id?: string; topicCardId?: string; error?: string; ready?: boolean };
      if (!response.ok) {
        setError(payload.error ?? "Не удалось сохранить");
        return;
      }
      mark(false);
      if (onSaved) {
        onSaved(payload, advance);
        return;
      }
      const base = `/admin/topics/${payload.topicCardId ?? topicCardId}`;
      const destination = payload.id && (!question || isAudio) ? base + "?tab=questions&q=" + payload.id : base;
      router.push(isAudio ? destination + (destination.includes("?") ? "&" : "?") + "saved=1" : destination);
      router.refresh();
    } catch {
      setError("Нет ответа сервера. Правки сохранены в форме.");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <form
      data-dirty={changed}
      aria-busy={loading || pending}
      onSubmit={submit}
      onChangeCapture={() => mark()}
      onPointerDownCapture={(e) => {
        if (!isAudio && (e.target as HTMLElement).closest("[data-timeline]")) mark();
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          e.currentTarget.requestSubmit();
        }
      }}
      className="w-full min-w-0 overflow-hidden rounded-[30px] border border-white/70 bg-white/[0.90] p-4 shadow-[0_18px_58px_rgba(15,23,42,0.11),inset_0_1px_0_rgba(255,255,255,0.82)] backdrop-blur md:p-6"
    >
      <fieldset disabled={loading || pending} className="min-w-0">
        <div
          className={
            workspace || isDescription ? "grid min-w-0 gap-3" : "grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,400px)]"
          }
        >
          <div className="grid min-w-0 content-start gap-3">
            {!workspace && (
              <div className={isDescription ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
                {lockedTopicId && selectedTopic ? (
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-muted">Выбранный квиз</span>
                    <div
                      className={`rounded-[20px] border p-3 shadow-[0_10px_30px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.70)] ${getCategoryCardClassName(selectedTopic.quizType.type)}`}
                    >
                      <div className="text-sm font-bold text-foreground">{selectedTopic.title}</div>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{selectedTopic.description}</p>
                    </div>
                  </div>
                ) : (
                  <label>
                    <span className="mb-1.5 block text-xs font-semibold text-muted">Квиз</span>
                    <select
                      aria-label="Квиз"
                      className="input text-sm"
                      value={topicCardId}
                      onChange={(event) => {
                        const nextTopicId = event.target.value;
                        setTopicCardId(nextTopicId);
                        const nextTopic = topics.find((topic) => topic.id === nextTopicId);
                        if (nextTopic && question?.mediaType !== "text")
                          setMediaType(getMediaTypeFromQuizType(nextTopic.quizType.type));
                      }}
                    >
                      {topics.map((topic) => (
                        <option key={topic.id} value={topic.id}>
                          {topic.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!isDescription && <div>
                  <span className="mb-1.5 block text-xs font-semibold text-muted">Тип медиа</span>
                  <div
                    className={`rounded-[20px] border p-3 shadow-[0_10px_30px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.70)] ${selectedTopic ? getCategoryCardClassName(selectedTopic.quizType.type) : "border-black/[0.06] bg-primary/[0.06]"}`}
                  >
                    <div
                      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${selectedTopic ? getCategoryBadgeClassName(selectedTopic.quizType.type) : "border-primary/20 bg-primary/10 text-primary"}`}
                    >
                      Тип медиа: {MEDIA_TYPE_LABELS[mediaType]}
                    </div>
                    {selectedTopic && (
                      <p className="mt-2 text-xs leading-5 text-muted">
                        {getMediaTypeDescription(
                          getCategoryDisplayName(selectedTopic.quizType.type),
                          expectedMediaType,
                        )}
                      </p>
                    )}
                    {mediaMismatch && (
                      <p className="mt-2 text-xs leading-5 text-warning">
                        У этого существующего вопроса тип медиа отличается от категории квиза. При смене квиза тип будет
                        выбран автоматически.
                      </p>
                    )}
                  </div>
                </div>}
              </div>
            )}
            {isDescription && (
              <div>
                <label htmlFor={hintId + "-prompt"} className="mb-1.5 block text-xs font-semibold text-muted">
                  Описание
                </label>
                <textarea
                  id={hintId + "-prompt"}
                  name="prompt"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  aria-describedby={hintId}
                  aria-invalid={!!descriptionError && description.length > 0}
                  className="input min-h-32 resize-y text-base"
                  rows={5}
                  required
                />
                <div id={hintId} className="mt-1 flex flex-wrap justify-end gap-x-3 text-xs">
                  {descriptionError && description.length > 0 && (
                    <span role="alert" className="mr-auto text-danger">{descriptionError}</span>
                  )}
                  <span className={length > DESCRIPTION_LIMIT ? "text-danger" : length >= DESCRIPTION_LIMIT * 0.9 ? "text-warning" : "text-muted"}>
                    {length} / {DESCRIPTION_LIMIT} символов
                  </span>
                </div>
              </div>
            )}
            <div className="relative">
              {!isDescription && mediaType === "text" && (
                <label className="mb-3 block text-sm">
                  Формулировка
                  <input className="input mt-1" name="prompt" defaultValue={question?.title ?? ""} required />
                </label>
              )}
              <label htmlFor={answerInputId} className="mb-1.5 block text-xs font-semibold text-muted">
                Правильный ответ
              </label>
              <input
                id={answerInputId}
                className="input text-sm"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                onBlur={() => {
                  window.setTimeout(() => setAnswerFocused(false), 120);
                }}
                onFocus={() => setAnswerFocused(true)}
                autoComplete="off"
                required
              />
              {answerFocused && similarAnswers.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-amber-300/30 bg-white/95 text-sm shadow-floating backdrop-blur">
                  <div className="border-b border-amber-200/45 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900">
                    Похожие ответы уже есть
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    {similarAnswers.map((candidate) => (
                      <div
                        key={candidate.id}
                        className="border-b border-black/[0.05] px-3 py-2.5 transition hover:bg-amber-50/45 last:border-b-0"
                      >
                        <div className="font-bold text-foreground">{candidate.answer}</div>
                        <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs leading-5 text-muted">
                          <span>
                            Квиз:{" "}
                            <Link
                              href={`/admin/topics/${candidate.topicId}`}
                              className="font-semibold text-primary hover:underline"
                            >
                              {candidate.topicTitle}
                            </Link>
                          </span>
                          {candidate.categoryType && (
                            <span>Категория: {getCategoryDisplayName(candidate.categoryType)}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div>
              <label htmlFor={notesId} className="mb-1.5 block text-xs font-semibold text-muted">Заметки</label>
              <textarea
                id={notesId}
                name="notes"
                rows={3}
                className="input min-h-20 resize-y text-sm"
                aria-describedby={notesId + "-hint"}
                defaultValue={contentNotes(question?.metadata)}
              />
              <p id={notesId + "-hint"} className="mt-1 text-xs text-muted">Служебная информация. Не отображается игрокам</p>
            </div>
            {isDescription && order && order.total > 1 && (
              <label className="grid grid-cols-[auto_6rem] items-center justify-start gap-2 text-sm text-muted">
                Номер в списке
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={order.total}
                  required
                  value={position}
                  onChange={(event) => setPosition(event.target.value)}
                />
              </label>
            )}
          </div>

          {mediaType !== "text" && (
            <aside className="grid min-w-0 content-start gap-4 rounded-[24px] border border-black/[0.06] bg-slate-950/[0.035] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.70)] md:p-5">
              <div className="min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-muted">Медиафайл</span>
                <MediaUploadField
                  kind={uploadKind}
                  value={mediaFilePath}
                  onChange={(path) => {
                    mark();
                    if (isAudio) {
                      setAudioStart("0");
                      setAudioDuration(undefined);
                      setError(null);
                    }
                    setMediaFilePath(path);
                  }}
                  onLocalPreviewChange={setLocalPreviewSrc}
                  onUploadStateChange={(state) => {
                    mark();
                    setUploadState(state);
                  }}
                />
              </div>

              {mediaType === "image" && mediaFilePath && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={localPreviewSrc ?? mediaFilePath}
                  alt="Предпросмотр вопроса"
                  className="mx-auto max-h-80 max-w-full object-contain"
                />
              )}
              {isAudio && (checking || missingSource || !audioEditorSrc || (originalSource && audioInfo === null)) && (
                <p className="text-sm text-muted" role="status">
                  {checking ? "Проверяем исходный трек…" : missingSource ?
                    "Исходный трек недоступен. Существующие фрагменты сохранятся. Для изменения начала загрузите полный трек." :
                    originalSource && audioInfo === null ? "Не удалось проверить аудио. Сервер повторит проверку при сохранении." :
                    "Загрузите аудиофайл, чтобы выбрать начало фрагмента."}
                </p>
              )}

              {mediaType === "video" && (
                <div className="grid gap-2 text-sm">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--studio-gold)]"
                      checked={videoMuted}
                      onChange={(event) => {
                        setVideoMuted(event.target.checked);
                        if (!event.target.checked) setVideoUnmuteOnAnswer(false);
                      }}
                    />
                    Воспроизводить видео без звука
                  </label>
                  <div className={videoMuted ? "ml-6" : "ml-6 text-muted"}>
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--studio-gold)]"
                        checked={videoUnmuteOnAnswer}
                        disabled={!videoMuted}
                        aria-describedby={soundHint}
                        onChange={(event) => setVideoUnmuteOnAnswer(event.target.checked)}
                      />
                      Включать звук при показе ответа
                    </label>
                    <p id={soundHint} className="ml-6 mt-1 text-xs leading-5 text-muted">
                      При раскрытии ответа видео автоматически воспроизводится с начала со звуком
                    </p>
                  </div>
                  {!onDraftPreview && hasVideo && (
                    <button className="btn" type="button" aria-haspopup="dialog" disabled={previewDisabled} onClick={openPreview}>
                      Предпросмотр
                    </button>
                  )}
                </div>
              )}
              {mediaType === "video" && !mediaFilePath && (
                <div className="rounded-2xl border border-black/[0.06] bg-white/70 p-4 text-xs leading-5 text-muted">
                  Загрузите mp4-файл, чтобы открыть таймлайн и выбрать фрагмент для проигрывания в квизе.
                </div>
              )}
              {mediaFilePath && !missingSource && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    mark();
                    setUploadState({ loading: false, error: null });
                    setMediaFilePath("");
                    setLocalPreviewSrc(null);
                  }}
                >
                  Убрать файл из вопроса
                </button>
              )}
            </aside>
          )}
        </div>

        {mediaType === "audio" && audioEditorSrc && (
          <div data-timeline className="mt-6 min-w-0">
            <AudioWaveformEditor
              key={audioEditorSrc}
              src={audioEditorSrc}
              initialStart={Number(audioStart)}
              initialEnd={originalSource ? question?.audioEnd : null}
              uploadStatus={
                uploadState.loading ? "uploading" : uploadState.error ? "error" : mediaFilePath ? "done" : "idle"
              }
              uploadError={uploadState.error}
              onDuration={setAudioDuration}
              onStartChange={(start) => {
                if (submitting.current) return;
                mark();
                setAudioStart(String(start));
                setError(null);
              }}
            />
            {tooLate && (
              <p role="alert" className="mt-2 text-sm text-warning">
                До конца трека меньше 10 секунд. {duration! < 10 ? "Загрузите более длинный трек." : "Выберите начало раньше."}
                {!changedAudio && " Текст можно сохранить без обновления фрагментов."}
              </p>
            )}
          </div>
        )}

        {hasVideo && (
          <div ref={timeline} data-timeline className="mt-6 min-w-0">
            <VideoTrimmer
              src={localPreviewSrc ?? mediaFilePath}
              initialStart={Number(videoStart)}
              initialEnd={Number(videoEnd)}
              onReadyChange={setVideoReady}
              onChange={({ start, end }) => {
                if (mediaFilePath === question?.mediaFilePath) initialRange.current ??= { start, end };
                setVideoStart(start.toString());
                setVideoEnd(end.toString());
              }}
            />
          </div>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {isDescription && !onDraftPreview && (
            <button type="button" className="btn" aria-haspopup="dialog" disabled={previewDisabled} onClick={openPreview}>
              Предпросмотр
            </button>
          )}
          {loading && generating ? (
            <span className="mr-auto flex items-center gap-2 text-sm text-muted" role="status">
              <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" />
              Сохранение вопроса и обновление аудиофрагментов…
            </span>
          ) : changed && !loading && <span className="mr-auto text-sm text-muted">Есть несохранённые изменения</span>}
          <button
            type="submit"
            className={workspace ? "btn" : "btn btn-primary w-full sm:w-auto"}
            disabled={!!descriptionError || loading || uploadState.loading || checking || (changedAudio && tooLate)}
          >
            <Save size={18} />
            {loading ? "Сохраняю..." : "Сохранить вопрос"}
          </button>
          {workspace && (
            <button type="submit" className="btn btn-primary" value="next" disabled={!!descriptionError || loading || uploadState.loading || checking || (changedAudio && tooLate)}>
              Сохранить и далее
            </button>
          )}
        </div>
      </fieldset>
      {previewOpen && (hasVideo || isDescription) && (
        <StudioDialog
          title="Предпросмотр"
          wide={isDescription}
          onClose={() => setPreviewOpen(false)}
          footer={<button className="btn" type="button" onClick={() => setPreviewOpen(false)}>К вопросу</button>}
        >
          {isDescription ? (
            <DescriptionPreview description={description} answer={answer} />
          ) : (
            <VideoPreview
              src={localPreviewSrc ?? mediaFilePath}
              start={Number(videoStart)}
              end={Number(videoEnd)}
              videoMuted={videoMuted}
              videoUnmuteOnAnswer={videoUnmuteOnAnswer}
              answer={answer}
            />
          )}
        </StudioDialog>
      )}
    </form>
  );
}
