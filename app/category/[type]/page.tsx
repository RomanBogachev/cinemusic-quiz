import { CardGrid } from "@/components/CardGrid";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthRequiredCard } from "@/components/AuthRequiredCard";
import { TopicCard } from "@/components/TopicCard";
import { getCurrentAdminUser } from "@/lib/auth";
import { getCategoryMeta, isQuizType } from "@/lib/categories";
import { prisma } from "@/lib/prisma";

export default async function CategoryPage({ params }: { params: { type: string } }) {
  if (!isQuizType(params.type)) notFound();
  const meta = getCategoryMeta(params.type);
  if (!meta) notFound();
  const adminUser = await getCurrentAdminUser();

  if (!adminUser) {
    return (
      <main className="quiz-shell">
        <AuthRequiredCard />
      </main>
    );
  }

  const topics = await prisma.topicCard.findMany({
    where: { published:true, quizType: { type: params.type } },
    include: { _count: { select: { questions: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <main className="quiz-shell">
      <div className="quiz-menu relative z-10">
        <Link href="/">← На главную</Link>
        <header>
          <h1>{meta.displayName}</h1>
        </header>
        {topics.length === 0 ? (
          <div className="rounded-[28px] border border-amber-100/15 bg-black/55 p-8 text-center shadow-[0_24px_90px_rgba(0,0,0,0.58)] backdrop-blur-xl">
            <h2 className="text-3xl font-bold text-white">Пока нет карточек</h2>
            <p className="mt-3 text-amber-50/70">Создайте первую тему в админке.</p>
          </div>
        ) : (
          <CardGrid>
            {topics.map((topic) => (
              <TopicCard
                key={topic.id}
                id={topic.id}
                title={topic.title}
                coverImage={topic.coverImage}
                questionCount={topic._count.questions}
              />
            ))}
          </CardGrid>
        )}
      </div>
    </main>
  );
}
