import type { Question } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { audioSourcePath } from "./sourceFiles";
import { ensureUploadDir, localPathFromPublicUpload, publicUploadPath } from "./files";
import { cutAudioSegment, probeDuration, runProcess } from "./audioProcessing";
import { prisma } from "./prisma";

export const clipLengths = { audioOnePath: 1, audioThreePath: 3, audioFivePath: 5, audioTenPath: 10 } as const;
type Field = keyof typeof clipLengths;
const fields = Object.keys(clipLengths) as Field[];
type Clips = Pick<Question, Field>;
type Edit = Partial<Clips & Pick<Question, "mediaType" | "mediaFilePath" | "audioStart" | "audioEnd">>;

export class AudioClipError extends Error {}

async function digest(file: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex").slice(0, 32);
}

async function signature(file: string, start: number) {
  return createHash("sha256").update(JSON.stringify([await digest(file), start])).digest("hex").slice(0, 32);
}

async function verify(file: string, seconds: number) {
  // Container duration can include encoder padding. Measure decoded audio instead.
  const progress = await runProcess("ffmpeg", [
    "-v", "error", "-xerror", "-progress", "pipe:1", "-i", file, "-map", "0:a:0", "-f", "null", "-",
  ]);
  const end = Array.from(progress.matchAll(/^out_time_us=(\d+)/gm)).at(-1);
  if (!end || Math.abs(Number(end[1]) / 1e6 - seconds) > 0.005) throw new Error("Incomplete clip");
}

async function validClips(question: Question, file: string, start: number) {
  if (fields.some((key) => !question[key])) return false;
  try {
    const stamp = await signature(file, start);
    for (const key of fields) {
      const url = question[key]!;
      const length = clipLengths[key];
      if (!/^\/uploads\/audio\/[\w.-]+\.mp3$/.test(url) || url === question.mediaFilePath) return false;
      const local = localPathFromPublicUpload(url);
      if (url.startsWith("/uploads/audio/segment-v2-")) {
        // The digest covers bytes verified before publication, so no additional decode is needed.
        if (!url.startsWith(`/uploads/audio/segment-v2-${stamp}-`) ||
          !url.endsWith(`-${await digest(local)}-${length}s.mp3`)) return false;
        continue;
      }
      // Older clips have no embedded source signature. Preserve valid existing sets.
      await verify(local, length);
    }
    return true;
  } catch {
    return false;
  }
}

async function sourceInfo(url: string | null) {
  if (!url) return null;
  try {
    const file = audioSourcePath(url);
    if (!(await stat(file)).isFile()) return null;
    return { file, duration: await probeDuration(file) };
  } catch {
    return null;
  }
}

export async function inspectAudio(q: Question) {
  const source = await sourceInfo(q.mediaFilePath);
  const start = q.audioStart ?? 0;
  return {
    hasSource: !!source,
    duration: source?.duration ?? null,
    needsGeneration: !!source && start + 10 <= source.duration && !(await validClips(q, source.file, start)),
  };
}

async function generate(file: string, start: number) {
  const dir = await ensureUploadDir("audio");
  const staging = await mkdtemp(path.join(dir, ".clips-"));
  const clips = {} as Record<Field, string>;
  const moved: string[] = [];
  try {
    const prefix = "segment-v2-" + await signature(file, start) + "-" + randomUUID();
    for (const key of fields) {
      const length = clipLengths[key];
      const temp = path.join(staging, key + ".mp3");
      await cutAudioSegment(file, temp, start, length);
      await verify(temp, length);
      clips[key] = publicUploadPath("audio", prefix + "-" + await digest(temp) + "-" + length + "s.mp3");
    }
    for (const key of fields) {
      const dest = localPathFromPublicUpload(clips[key]);
      await rename(path.join(staging, key + ".mp3"), dest);
      moved.push(dest);
    }
    return clips;
  } catch {
    await Promise.allSettled(moved.map((name) => rm(name, { force: true })));
    throw new AudioClipError("Не удалось создать все четыре фрагмента. Прежние сохранены. Повторите сохранение.");
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

// Only ever reclaim files owned by this generator. Never remove originals or legacy sets.
async function reclaim(clips: Clips) {
  for (const key of fields) {
    const url = clips[key];
    if (!url || !/^\/uploads\/audio\/segment-v2-[a-f0-9-]+-(1|3|5|10)s\.mp3$/.test(url)) continue;
    const used = await prisma.question.findFirst({
      where: { OR: [{ mediaFilePath: url }, ...fields.map((field) => ({ [field]: url }))] },
      select: { id: true },
    });
    if (!used) await rm(localPathFromPublicUpload(url), { force: true });
  }
}

export async function prepareAudio(data: Edit, previous?: Question) {
  // Paths are server-owned, even when a client submits stale question JSON.
  for (const key of fields) delete data[key];
  const url = data.mediaFilePath === undefined ? previous?.mediaFilePath ?? null : data.mediaFilePath;
  if ((data.mediaType ?? previous?.mediaType) !== "audio") {
    if (previous?.mediaType === "audio") for (const key of fields) data[key] = null;
    return;
  }
  const start = data.audioStart ?? previous?.audioStart ?? 0;
  const sameSource = previous?.mediaType === "audio" && previous.mediaFilePath === url;
  const unchanged = sameSource && start === (previous.audioStart ?? 0);
  if (!url && !previous?.mediaFilePath && !fields.some((key) => previous?.[key])) return;
  if (!url && previous?.mediaFilePath && data.mediaFilePath === null) {
    // Explicit detach, never unlink the source or its existing clips.
    for (const key of fields) data[key] = null;
    data.audioStart = data.audioEnd = null;
    return;
  }
  const source = await sourceInfo(url);
  if (!source || start + 10 > source.duration) {
    if (unchanged) {
      data.audioStart = previous.audioStart;
      data.audioEnd = previous.audioEnd;
      return;
    }
    throw new AudioClipError(!source
      ? "Исходный трек недоступен. Загрузите аудиофайл."
      : "До конца трека меньше 10 секунд. Выберите более раннее начало или другой трек.");
  }
  data.audioStart = start;
  data.audioEnd = start + 1;
  if (unchanged && await validClips(previous, source.file, start)) return;
  const clips = await generate(source.file, start).catch((error) => {
    if (error instanceof AudioClipError) throw error;
    throw new AudioClipError("Не удалось записать фрагменты. Проверьте доступность хранилища.");
  });
  Object.assign(data, clips);
  return {
    committed: async () => { if (previous) await reclaim(previous).catch(() => {}); },
    rolledBack: () => reclaim(clips).catch(() => {}),
  };
}
