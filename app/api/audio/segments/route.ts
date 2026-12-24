import { Prisma } from "@prisma/client";
import { AudioClipError, inspectAudio, prepareAudio } from "@/lib/audioClips";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

export async function GET(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;
  const id = request.nextUrl.searchParams.get("questionId") ?? "";
  const question = await prisma.question.findUnique({ where: { id } });
  if (!question || question.mediaType !== "audio") {
    return NextResponse.json({ error: "Аудиовопрос не найден" }, { status: 404 });
  }
  return NextResponse.json(await inspectAudio(question), { headers: { "Cache-Control": "private, no-store" } });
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
  if (!question.mediaFilePath) {
    return NextResponse.json({ error: "Загрузите исходный трек" }, { status: 400 });
  }
  const updates = { audioStart: parsed.data.startTime };
  let clips: Awaited<ReturnType<typeof prepareAudio>>;
  let updated;
  try {
    clips = await prepareAudio(updates, question);
    const { hasSource, duration } = await inspectAudio({ ...question, ...updates });
    if (!hasSource || !duration || updates.audioStart + 10 > duration) {
      await clips?.rolledBack();
      return NextResponse.json({ error: "Проверьте исходный трек и начало фрагмента" }, { status: 422 });
    }
    updated = await prisma.question.update({
      where: { id: question.id, updatedAt: question.updatedAt },
      data: updates,
    });
    await clips?.committed();
    return NextResponse.json({
      ok: true,
      duration,
      question: updated,
      segments: {
        1: updated.audioOnePath,
        3: updated.audioThreePath,
        5: updated.audioFivePath,
        10: updated.audioTenPath,
      },
    });
  } catch (error) {
    await clips?.rolledBack();
    if (error instanceof AudioClipError) return NextResponse.json({ error: error.message }, { status: 422 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Вопрос изменился. Проверьте текущую версию." }, { status: 409 });
    }
    return NextResponse.json({ error: "Не удалось подтвердить сохранение фрагментов" }, { status: 500 });
  }
}
