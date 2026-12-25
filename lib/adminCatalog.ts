import { isQuizType } from "@/lib/categories";
import { getMediaTypeFromQuizType } from "@/lib/mediaTypes";
import { prisma } from "@/lib/prisma";
import { catalogReady } from "@/lib/ready";

export async function getAdminCatalog() {
  const topics = await prisma.topicCard.findMany({
    select: {
      id: true,
      title: true,
      description: true,
      coverImage: true,
      published: true,
      updatedAt: true,
      quizType: { select: { type: true } },
      questions: {
        select: {
          updatedAt: true,
          sortOrder: true,
          title: true,
          answer: true,
          mediaType: true,
          mediaFilePath: true,
          videoStart: true,
          videoEnd: true,
          audioOnePath: true,
          audioThreePath: true,
          audioFivePath: true,
          audioTenPath: true,
          audioStart: true,
          audioEnd: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  const ready = await catalogReady(topics.flatMap(t => t.questions));
  // Keep answers, editorial notes and file paths server-side.
  return topics
    .map(({ questions, updatedAt, quizType, ...topic }) => {
      const category = quizType.type;
      const type = getMediaTypeFromQuizType(category);
      const total = questions.length;
      const complete = questions.filter(
        (q) => (q.mediaType === "text" || q.mediaType === type) && ready(q, category),
      ).length;
      const missing = questions.filter(
        (q) => q.mediaType !== "text" && !q.mediaFilePath && !ready(q, category),
      ).length;
      const ordered = questions.every(
        (q, i) =>
          q.sortOrder > 0 && (!i || questions[i - 1].sortOrder !== q.sortOrder),
      );
      const valid =
        !!topic.title.trim() &&
        isQuizType(category) &&
        ordered &&
        total > 0 &&
        complete === total;
      const changed = questions.reduce(
        (last, q) => Math.max(last, q.updatedAt.getTime()),
        updatedAt.getTime(),
      );
      return { ...topic, category, total, complete, missing, valid, changed };
    })
    .sort(
      (a, b) => b.changed - a.changed || a.title.localeCompare(b.title, "ru"),
    );
}

export type CatalogItem = Awaited<ReturnType<typeof getAdminCatalog>>[number];
