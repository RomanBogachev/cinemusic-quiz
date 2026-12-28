import type { Member, Team, Topic, Picked } from "./types";
import { useState } from "react";
import { Plus } from "lucide-react";

export const statuses: Record<string, string> = {
  draft: "Черновик",
  lobby: "Лобби",
  active: "Идёт игра",
  paused: "На паузе",
  completed: "Завершена",
  cancelled: "Отменена",
};
export function Badge({ team }: { team: Team }) {
  return (
    <span className="host-badge">
      <span style={{ background: team.color }} />
      {team.name}
    </span>
  );
}
export function Connection({ team }: { team: Member }) {
  if (!team.online)
    return team.device ? (
      <small className="text-orange-300">Нет связи</small>
    ) : (
      <small className="text-muted">Ожидание</small>
    );
  const r = team.rtt;
  return (
    <small
      className={
        r > 200 ? "text-danger" : r > 100 ? "text-orange-300" : "text-success"
      }
    >
      {r > 200
        ? "Высокая задержка"
        : r > 100
          ? "Задержка"
          : r > 50
            ? "Хорошая связь"
            : r == null
              ? "На связи"
              : "Отличная связь"}
      {r != null && " · " + Math.round(r) + " мс"}
    </small>
  );
}

export function AddQuiz({
  topics,
  selected,
  onAdd,
  disabled,
}: {
  topics: Topic[];
  selected: Picked[];
  onAdd: (item: Picked) => void;
  disabled?: boolean;
}) {
  const [id, pick] = useState("");
  const available = topics.filter(
    (t) => t.count > 0 && !selected.some((s) => s.topicId === t.id),
  );
  const topicId = available.find((t) => t.id === id)?.id || available[0]?.id;
  return available.length ? (
    <div className="host-line">
      <select
        className="input flex-1"
        name="topic"
        aria-label="Квиз"
        value={topicId}
        onChange={(e) => pick(e.target.value)}
      >
        {available.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title} · {t.count} вопр.
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn"
        disabled={disabled}
        onClick={() => onAdd({ topicId, points: 1 })}
      >
        <Plus size={16} />
        Добавить квиз
      </button>
    </div>
  ) : (
    <p className="text-muted">
      {selected.length
        ? "Все доступные квизы добавлены"
        : "Опубликуйте квиз с вопросами в студии"}
    </p>
  );
}
