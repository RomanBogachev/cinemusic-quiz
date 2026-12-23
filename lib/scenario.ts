import { z } from "zod";
const line = z.string().trim().min(1);
const optional = line.optional();
export const editorial = z
  .object({
    difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    source: z
      .object({
        title: optional,
        originalTitle: optional,
        year: z.number().int().min(1).max(9999).optional(),
        performer: optional,
        composer: optional,
      })
      .strict()
      .optional(),
    media: z
      .object({
        description: optional,
        recommendedDurationSeconds: z.number().positive().optional(),
        searchQueries: z.array(line).optional(),
      })
      .strict()
      .optional(),
    adminNotes: optional,
  })
  .strict();
const common = editorial.extend({
  order: z.number().int().positive().max(2147483647),
  answer: z.object({ correct: line }).strict(),
});
function category(category: "photo" | "music" | "video", type: "image" | "audio" | "video") {
  return z
    .object({
      category: z.literal(category),
      title: line.min(2),
      description: line.min(2),
      externalId: optional,
      questions: z
        .array(
          z.union([
            common.extend({ type: z.literal(type), question: optional }),
            common.omit({ media: true }).extend({ type: z.literal("text"), question: line }),
          ]),
        )
        .nonempty(),
    })
    .strict();
}
export const scenario = z
  .object({
    schemaVersion: z.literal("1.0"),
    quiz: z.discriminatedUnion("category", [
      category("photo", "image"),
      category("music", "audio"),
      category("video", "video"),
    ]),
  })
  .strict()
  .superRefine(({ quiz }, ctx) => {
    const orders = new Set<number>();
    quiz.questions.forEach(({ order }, i) => {
      if (orders.has(order))
        ctx.addIssue({ code: "custom", path: ["quiz", "questions", i, "order"], message: "Повтор номера" });
      orders.add(order);
    });
  });
export type Scenario = z.infer<typeof scenario>;
