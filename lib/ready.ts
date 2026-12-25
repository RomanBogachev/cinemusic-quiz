import { descriptionProblem } from "./description";
import { stat, access } from "node:fs/promises";
import { accessSync, constants, statSync } from "node:fs";
import { isAllowedExtension, localPathFromPublicUpload } from "./files";
import { audioSourcePath, sourcePrefix } from "./sourceFiles";
import type { Question } from "@prisma/client";

type Item = Pick<
  Question,
  "title" | "answer" | "mediaType" | "mediaFilePath" | "videoStart" | "videoEnd" | "audioStart" | "audioEnd"
> & Partial<Pick<Question, "audioOnePath" | "audioThreePath" | "audioFivePath" | "audioTenPath">>;

function clipPaths(q: Item) {
  return [q.audioOnePath, q.audioThreePath, q.audioFivePath, q.audioTenPath].filter(
    (url): url is string => !!url && url !== q.mediaFilePath && /^\/uploads\/audio\/[\w.-]+\.mp3$/.test(url),
  );
}

function localFile(url: string) {
  return url.startsWith(sourcePrefix) ? audioSourcePath(url) : localPathFromPublicUpload(url);
}

export function sourceAvailable(url: string | null) {
  if (!url) return false;
  try {
    const file = localFile(url);
    const info = statSync(file);
    accessSync(file, constants.R_OK);
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

export function playableClip(q: { id: string; mediaFilePath: string | null }, url: string | null, seconds: 1 | 3 | 5 | 10) {
  if (url && url !== q.mediaFilePath && /^\/uploads\/audio\/[\w.-]+\.mp3$/.test(url) && sourceAvailable(url)) return url;
  return "/api/audio/play/" + q.id + "?seconds=" + seconds;
}

export function hasAudioSet(q: Item) {
  if (q.mediaType !== "audio") return false;
  const clips = clipPaths(q);
  return clips.length === 4 && clips.every(sourceAvailable);
}

function fields(q: Item, category?: string) {
  if (!q.answer.trim()) return "Заполните ответ";
  if (category === "description")
    return q.mediaType === "text" ? descriptionProblem(q.title) : "Тип вопроса не соответствует категории";
  if (q.mediaType === "text") return q.title?.trim() ? null : "Добавьте текст вопроса";
  const path = q.mediaFilePath,
    kind = q.mediaType;
  if (!path) return "Добавьте файл";
  if (
    !(kind === "audio" || kind === "video" || kind === "image") ||
    (!path.startsWith("/uploads/" + (kind === "image" ? "images" : kind) + "/") && !(kind === "audio" && path.startsWith(sourcePrefix))) ||
    !isAllowedExtension(kind, path)
  )
    return "Проверьте формат файла";
  if (kind === "video" && ((q.videoStart ?? 0) < 0 || (q.videoEnd ?? 0) - (q.videoStart ?? 0) < 0.5))
    return "Проверьте границы видео";
  if (
    kind === "audio" &&
    (q.audioStart == null || q.audioStart < 0 || (q.audioEnd != null && q.audioEnd <= q.audioStart))
  )
    return "Проверьте границы аудио";
  return null;
}
export function problem(q: Item, category?: string) {
  if (category === "description") return fields(q, category);
  if (q.answer.trim() && hasAudioSet(q)) return null;
  const issue = fields(q);
  if (issue || q.mediaType === "text") return issue;
  const path = q.mediaFilePath!;
  try {
    const local = localFile(path);
    const file = statSync(local);
    if (!file.isFile() || !file.size) return "Пустой или недоступный файл";
    accessSync(local, constants.R_OK);
    return null;
  } catch {
    return "Файл недоступен";
  }
}

// Deduplicate file checks across the catalog and bound concurrent filesystem work.
export async function catalogReady(items: Item[]) {
  const paths = new Map<string, boolean>();
  for (const q of items) {
    if (q.mediaType !== "text" && q.mediaFilePath && !fields(q)) paths.set(q.mediaFilePath, false);
    if (q.mediaType === "audio") for (const clip of clipPaths(q)) paths.set(clip, false);
  }
  const queue = Array.from(paths.keys());
  async function worker() {
    while (queue.length) {
      const path = queue.pop()!;
      try {
        const local = localFile(path);
        const file = await stat(local);
        if (file.isFile() && file.size) {
          await access(local, constants.R_OK);
          paths.set(path, true);
        }
      } catch {
        /* Unavailable files remain marked as incomplete. */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, queue.length) }, worker));
  return (q: Item, category?: string) => {
    if (category === "description") return !fields(q, category);
    if (!fields(q) && (q.mediaType === "text" || paths.get(q.mediaFilePath!))) return true;
    const clips = clipPaths(q);
    return !!q.answer.trim() && q.mediaType === "audio" && clips.length === 4 && clips.every(url => paths.get(url));
  };
}
export function ready(q: Item, category?: string) {
  return !problem(q, category);
}
