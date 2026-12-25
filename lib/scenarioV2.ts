import { z } from "zod";
import { DESCRIPTION_LIMIT, descriptionProblem } from "./description";

const title = z.string().trim().min(2).regex(/\S[\s\S]*\S/);
const question = z.object({
  order: z.number().int().positive().max(2147483647).describe("Уникальный номер в пределах квиза"),
  answer: z.string().trim().min(1).regex(/\S/),
  notes: z.string().optional(),
}).strict();

const videoQuestion = question.extend({
  videoMuted: z.boolean().optional().describe("Без звука во время вопроса, по умолчанию false"),
  videoUnmuteOnAnswer: z.boolean().optional().describe("Перезапуск со звуком при ответе, действует только при videoMuted"),
});
const descriptionQuestion = question.extend({
  // Zod's string.max counts UTF-16 code units. Use the same Unicode limit as the editor
  // and expose it as maxLength through the JSON Schema generator's jsonDescription hook.
  description: z.string().superRefine((value, ctx) => {
    const message = descriptionProblem(value);
    if (message) ctx.addIssue({ code: "custom", message });
  }).describe(JSON.stringify({ description: "Задание для игроков", maxLength: DESCRIPTION_LIMIT, pattern: "\\S" })),
});
const baseQuiz = z.object({ title, description: title }).strict();

export const scenarioV2 = z.object({
  schemaVersion: z.literal("2.0"),
  quiz: z.discriminatedUnion("category", [
    baseQuiz.extend({ category: z.enum(["photo", "music"]), questions: z.array(question).nonempty() }),
    baseQuiz.extend({ category: z.literal("video"), questions: z.array(videoQuestion).nonempty() }),
    baseQuiz.extend({ category: z.literal("description"), questions: z.array(descriptionQuestion).nonempty() }),
  ]),
}).strict().superRefine(({ quiz }, ctx) => {
  // JSON Schema cannot express uniqueness by just one property of each item.
  const orders = new Set<number>();
  quiz.questions.forEach(({ order }, index) => {
    if (orders.has(order))
      ctx.addIssue({ code: "custom", path: ["quiz", "questions", index, "order"], message: "Повтор номера" });
    orders.add(order);
  });
});

export type ScenarioV2 = z.infer<typeof scenarioV2>;
