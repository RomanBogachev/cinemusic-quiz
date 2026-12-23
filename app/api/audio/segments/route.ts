import { Prisma } from "@prisma/client";
import path from "path";
import { randomUUID } from "crypto";
import { rm } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { cutAudioSegment, probeDuration } from "@/lib/audioProcessing";
import { prisma } from "@/lib/prisma";
import { resolveUploadPublicPath } from "@/lib/files";

export const dynamic = "force-dynamic";

const segmentSchema = z
  .object({
    questionId: z.string().min(1),
    expectedUpdatedAt: z.string().datetime().optional(),
    startTime: z.coerce.number().min(0),
    endTime: z.coerce.number().min(0.1),
  })
  .superRefine((value, ctx) => {
    if (value.endTime <= value.startTime) {
      ctx.addIssue({ code: "custom", path: ["endTime"], message: "Конец должен быть больше начала" });
    }
    if (value.endTime - value.startTime < 0.1) {
      ctx.addIssue({ code: "custom", path: ["endTime"], message: "Минимальная длительность фрагмента 0.1 сек" });
    }
    if (Math.abs(value.endTime - value.startTime - 1) > 0.01) {
      ctx.addIssue({
        code: "custom",
        path: ["endTime"],
        message: "Базовый выбранный фрагмент должен быть ровно 1 секунда",
      });
    }
  });

const durations = [
  ["audioOnePath", 1],
  ["audioThreePath", 3],
  ["audioFivePath", 5],
  ["audioTenPath", 10],
] as const;

function publicAudioPath(fileName: string) {
  return `/uploads/audio/${fileName}`;
}

export async function POST(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const parsed = segmentSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Некорректные данные" }, { status: 400 });
  }

  const question = await prisma.question.findUnique({ where: { id: parsed.data.questionId } });
  if (!question || question.mediaType !== "audio") {
    return NextResponse.json({ error: "Аудиовопрос не найден" }, { status: 404 });
  }
  if (parsed.data.expectedUpdatedAt && question.updatedAt.toISOString() !== parsed.data.expectedUpdatedAt) {
    return NextResponse.json({ error: "Вопрос изменился. Проверьте текущую версию." }, { status: 409 });
  }
  if (!question.mediaFilePath?.startsWith("/uploads/audio/")) {
    return NextResponse.json({ error: "Исходный аудиофайл должен быть из локальных uploads" }, { status: 400 });
  }

  const sourcePath = resolveUploadPublicPath(question.mediaFilePath.replace(/^\/uploads\//, "").split("/"));
  const sourceDuration = await probeDuration(sourcePath).catch(() => null);
  if (!sourceDuration) {
    return NextResponse.json({ error: "Не удалось прочитать исходный аудиофайл" }, { status: 400 });
  }
  const { startTime, endTime } = parsed.data;

  if (endTime > sourceDuration) {
    return NextResponse.json({ error: "Конец фрагмента выходит за длительность файла" }, { status: 400 });
  }
  if (startTime + 10 > sourceDuration) {
    return NextResponse.json({ error: "От выбранного начала до конца файла меньше 10 секунд" }, { status: 400 });
  }

  const baseName = `segment-${question.id}-${Date.now()}-${randomUUID()}`;
  const updates: Record<string, string | number> = {
    audioStart: startTime,
    audioEnd: endTime,
  };

  // Never unlink existing files. Other questions may still reference them.
  const generated: string[] = [];
  let updated;
  try {
    for (const [field, duration] of durations) {
      const fileName = `${baseName}-${duration}s.mp3`;
      const outputPath = path.join(path.dirname(sourcePath), fileName);
      generated.push(outputPath);
      await cutAudioSegment(sourcePath, outputPath, startTime, duration);
      const actual = await probeDuration(outputPath);
      if (Math.abs(actual - duration) > 0.15) throw new Error("Incomplete segment");
      updates[field] = publicAudioPath(fileName);
    }
  } catch {
    await Promise.allSettled(generated.map((file) => rm(file, { force: true })));
    return NextResponse.json({ error: "Не удалось создать все четыре фрагмента. Прежние сохранены." }, { status: 422 });
  }

  try {
    updated = await prisma.question.update({
      where: { id: question.id, updatedAt: question.updatedAt },
      data: updates,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      await Promise.allSettled(generated.map((file) => rm(file, { force: true })));
      return NextResponse.json(
        { error: "Вопрос изменился во время нарезки. Проверьте текущую версию." },
        { status: 409 }
      );
    }
    // A disconnected client cannot determine if the database committed the update.
    return NextResponse.json({ error: "Не удалось подтвердить сохранение фрагментов" }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    duration: sourceDuration,
    question: updated,
    segments: {
      1: updated.audioOnePath,
      3: updated.audioThreePath,
      5: updated.audioFivePath,
      10: updated.audioTenPath,
    },
  });
}
