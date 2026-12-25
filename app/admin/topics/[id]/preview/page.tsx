import { editorSource } from "@/lib/sourceFiles";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminLayout } from "@/components/AdminLayout";
import { DescriptionPreview } from "@/components/DescriptionPreview";
import { VideoPreview } from "@/app/admin/_components/VideoPreview";
import { SegmentPlayer } from "@/components/SegmentPlayer";
import { isAdminAuthenticated } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { problem, sourceAvailable } from "@/lib/ready";

export default async function QuizPreview({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { q?: string };
}) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  const topic = await prisma.topicCard.findUnique({
    where: { id: params.id },
    select: {
      title: true,
      quizType: { select: { type: true } },
      questions: { select: { id: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] },
    },
  });
  if (!topic) notFound();
  const ids = topic.questions;
  const index = Math.max(
    0,
    ids.findIndex((q) => q.id === searchParams.q),
  );
  const q = ids.length
    ? await prisma.question.findUnique({ where: { id: ids[index].id, topicCardId: params.id } })
    : null;
  const base = "/admin/topics/" + params.id;
  const description = topic.quizType.type === "description";
  const error = q ? problem(q, topic.quizType.type) : "Добавьте первый вопрос";
  return (
    <AdminLayout>
      <header className="studio-heading">
        <div>
          <p>
            Предпросмотр · {q ? index + 1 : 0} из {ids.length}
          </p>
          <h1>{topic.title}</h1>
        </div>
        <Link className="btn btn-ghost" href={base + (q ? "?tab=questions&q=" + q.id : "/questions/new")}>
          {q ? "К вопросу" : "Добавить вопрос"}
        </Link>
      </header>
      <section key={q?.id} className="panel studio-preview space-y-4 p-5 text-center">
        {!description && q?.mediaType === "text" && q.title && <h2 className="text-xl">{q.title}</h2>}
        {error ? (
          <p role="status">{error}</p>
        ) : description && q ? (
          <DescriptionPreview description={q.title ?? ""} answer={q.answer} />
        ) : (
          q && (q.mediaFilePath || q.mediaType === "audio") &&
          (q.mediaType === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="mx-auto max-h-[53vh] object-contain" src={q.mediaFilePath!} alt="Кадр вопроса" />
          ) : q.mediaType === "audio" ? (
            <SegmentPlayer
              src={editorSource(q.mediaFilePath ?? "")}
              start={q.audioStart ?? 0}
              segments={{ 1: q.audioOnePath, 3: q.audioThreePath, 5: q.audioFivePath, 10: q.audioTenPath }}
            />
          ) : (
            <VideoPreview
              src={q.mediaFilePath!}
              start={q.videoStart ?? 0}
              end={q.videoEnd ?? 0}
              videoMuted={q.videoMuted}
              videoUnmuteOnAnswer={q.videoUnmuteOnAnswer}
              answer={q.answer}
            />
          ))
        )}
        {q?.mediaType === "audio" && q.mediaFilePath && sourceAvailable(q.mediaFilePath) && (
          <details>
            <summary className="cursor-pointer text-muted">Исходный трек</summary>
            <audio src={editorSource(q.mediaFilePath)} controls preload="none" className="mx-auto mt-3 w-full max-w-xl" />
          </details>
        )}
        {q && ((!description && q.mediaType !== "video") || error) && (
          <details>
            <summary className="cursor-pointer text-[var(--studio-gold)]">Показать ответ</summary>
            <p className="mt-3 text-xl">{q.answer}</p>
          </details>
        )}
      </section>
      <nav className="mt-4 flex justify-between">
        {[-1, 1].map((delta) =>
          ids[index + delta] ? (
            <Link className="btn btn-ghost" key={delta} href={base + "/preview?q=" + ids[index + delta].id}>
              {delta < 0 ? "← Назад" : "Далее →"}
            </Link>
          ) : (
            <span key={delta} />
          ),
        )}
      </nav>
    </AdminLayout>
  );
}
