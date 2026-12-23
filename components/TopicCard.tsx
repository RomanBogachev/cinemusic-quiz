"use client";

import { Clapperboard } from "lucide-react";
import Link from "next/link";

type TopicCardProps = {
  id: string;
  title: string;
  description: string;
  coverImage?: string | null;
  questionCount?: number;
};

export function TopicCard({ id, title, description, coverImage, questionCount }: TopicCardProps) {
  return (
    <Link href={`/topic/${id}`} className="group quiz-card">
      <div className="aspect-[16/8] w-full overflow-hidden bg-cinema-graphite">
        {coverImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverImage} alt="" className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(255,216,145,0.16),rgba(67,81,122,0.14)_42%,rgba(0,0,0,0.74))]">
            <Clapperboard className="text-amber-100/70" size={54} strokeWidth={1.4} />
          </div>
        )}
      </div>
      <div className="p-6 text-center">
        <div className="mb-3 text-center text-xs font-bold uppercase tracking-[0.18em] text-amber-200/80">
          {questionCount ?? 0} вопросов
        </div>
        <h3 className="text-center text-2xl font-bold leading-tight tracking-[-0.03em] text-white">{title}</h3>
        <p className="mx-auto mt-3 min-h-[3.5rem] max-w-sm text-center text-sm leading-6 text-amber-50/70">
          {description}
        </p>
      </div>
    </Link>
  );
}
