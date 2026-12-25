import { Clapperboard } from "lucide-react";
import Link from "next/link";

const forms = new Intl.PluralRules("ru");

type TopicCardProps = {
  id: string;
  title: string;
  coverImage?: string | null;
  questionCount: number;
};

export function TopicCard({ id, title, coverImage, questionCount }: TopicCardProps) {
  const form = forms.select(questionCount);
  return (
    <Link href={`/topic/${id}`} className="quiz-card poster">
      {coverImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverImage} alt="" loading="lazy" />
      ) : (
        <span aria-hidden="true"><Clapperboard /></span>
      )}
      <div>
        <h2>{title}</h2>
        <p>
          {questionCount} {form === "one" ? "вопрос" : form === "few" ? "вопроса" : "вопросов"}
        </p>
      </div>
    </Link>
  );
}
