import { descriptionProblem } from "./description";
import { editorial } from "./scenario";
import { z } from "zod";

export const mediaTypeSchema = z.enum(["image", "audio", "video", "text"]);

export const topicSchema = z.object({
  title: z.string().trim().min(2, "Название слишком короткое"),
  description: z.string().trim().min(2, "Описание слишком короткое"),
  quizTypeId: z.string().min(1, "Выберите тип категории"),
  coverImage: z.string().trim().optional().nullable(),
});

const questionBaseSchema = z.object({
  topicCardId: z.string().min(1),
  title: z.string().trim().optional().nullable(),
  answer: z.string().trim().min(1, "Ответ обязателен"),
  mediaType: mediaTypeSchema,
  mediaFilePath: z.string().trim().min(1).nullable(),
  metadata: editorial.extend({ notes: z.string().optional() }).optional(),
  audioStart: z.coerce.number().min(0).optional().nullable(),
  audioEnd: z.coerce.number().min(0).optional().nullable(),
  audioOnePath: z.string().trim().optional().nullable(),
  audioThreePath: z.string().trim().optional().nullable(),
  audioFivePath: z.string().trim().optional().nullable(),
  audioTenPath: z.string().trim().optional().nullable(),
  videoMuted: z.boolean().default(false),
  videoUnmuteOnAnswer: z.boolean().default(false),
  videoStart: z.coerce.number().min(0).optional().nullable(),
  videoEnd: z.coerce.number().min(0).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

function refineQuestion(value: Partial<z.infer<typeof questionBaseSchema>>, ctx: z.RefinementCtx) {
  if (value.mediaType && value.mediaType !== "video" && (value.videoMuted || value.videoUnmuteOnAnswer)) {
    ctx.addIssue({ code: "custom", path: ["videoMuted"], message: "Настройки звука доступны только для видеовопросов" });
  }
  if (value.mediaType === "text" && !value.title?.trim()) ctx.addIssue({ code: "custom", message: "Введите вопрос" });
  if (!value.mediaFilePath) return;
  if (value.mediaType === "audio" && value.audioStart == null) {
    ctx.addIssue({ code: "custom", path: ["audioStart"], message: "Укажите старт аудио" });
  }
  if (value.mediaType === "video") {
    if (value.videoStart == null) {
      ctx.addIssue({ code: "custom", path: ["videoStart"], message: "Укажите старт видео" });
    }
    if (value.videoEnd == null) {
      ctx.addIssue({ code: "custom", path: ["videoEnd"], message: "Укажите конец видео" });
    }
    if (value.videoStart != null && value.videoEnd != null && value.videoEnd <= value.videoStart) {
      ctx.addIssue({ code: "custom", path: ["videoEnd"], message: "Конец должен быть больше старта" });
    }
    if (value.videoStart != null && value.videoEnd != null && value.videoEnd - value.videoStart < 0.5) {
      ctx.addIssue({ code: "custom", path: ["videoEnd"], message: "Фрагмент должен длиться не меньше 0.5 сек" });
    }
  }
}

function normalizeVideoSound<T extends Partial<z.infer<typeof questionBaseSchema>>>(value: T) {
  return value.videoMuted === false
    ? { ...value, videoUnmuteOnAnswer: false }
    : value;
}

export const questionSchema = questionBaseSchema.superRefine(refineQuestion).transform(normalizeVideoSound);

export const questionUpdateSchema = questionBaseSchema.partial().superRefine(refineQuestion).transform(normalizeVideoSound);

// Only the description category uses the new limit. Older text questions in
// media quizzes retain their original validation and can still be edited.
const descriptionFields = questionBaseSchema.extend({
  title: z.string().superRefine((title, ctx) => {
    const message = descriptionProblem(title);
    if (message) ctx.addIssue({ code: "custom", message });
  }),
  mediaType: z.literal("text"),
  mediaFilePath: z.null().default(null),
});

export const descriptionQuestionSchema = descriptionFields.superRefine(refineQuestion);
export const descriptionUpdateSchema = descriptionFields.partial().superRefine(refineQuestion);

export const uploadKindSchema = z.enum(["image", "audio", "video", "cover"]);

export const quizKindSchema = z.enum(["photo", "music", "video", "description"]);
