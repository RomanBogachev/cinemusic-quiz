"use client";

import { AudioLines, Film, Trophy } from "lucide-react";
import { useState, useEffect, type ReactNode } from "react";
import { Deco } from "@/components/Deco";
import { DescriptionStage } from "@/components/DescriptionStage";
import type { Session } from "@/app/admin/teams/types";
import type { PlayerQuestion } from "@/components/QuestionPlayer";
import type { MediaCommand } from "@/components/SegmentPlayer";
import styles from "./display.module.css";

type Player = {
  id: string;
  name: string;
  color: string;
  points: number;
  quizPoints: number;
  sessionPoints: number;
  online: boolean;
};
type ScoreMode = "quiz" | "session" | "total";
export type Screen = {
  name: string;
  status: string;
  testing: boolean;
  teams: Player[];
  quiz: { title: string; count: number; points: number; coverImage?: string | null } | null;
  questionIndex: number;
  question: PlayerQuestion | null;
  roundId: string;
  phase: string;
  currentTeamId: string | null;
  winnerTeamId: string | null;
  wrongTeamId: string | null;
  awardedPoints: number;
  results: ScoreMode | null;
  media: (MediaCommand & { volume?: number; checkpoint?: number }) | null;
  serverTime: number;
};

function pointsText(n: number) {
  const count = Math.abs(n);
  return (
    n +
    " " +
    (count % 100 >= 11 && count % 100 <= 14
      ? "очков"
      : count % 10 === 1
        ? "очко"
        : [2, 3, 4].includes(count % 10)
          ? "очка"
          : "очков")
  );
}

function usePage(count: number) {
  const pages = Math.ceil(count / 8);
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (pages < 2) return;
    const timer = setInterval(() => setPage((i) => (i + 1) % pages), 8500);
    return () => clearInterval(timer);
  }, [pages]);
  return { page: page < pages ? page : 0, pages };
}

function Results({ mode, teams, final }: { mode: ScoreMode; teams: Player[]; final: boolean }) {
  const title = { quiz: "Результаты квиза", session: "Результаты игры", total: "Общий рейтинг" }[mode];
  const points = (t: Player) =>
    mode === "total" ? t.points : mode === "quiz" ? t.quizPoints : t.sessionPoints;
  const sorted = [...teams].sort((a, b) => points(b) - points(a) || a.name.localeCompare(b.name, "ru"));
  const { page, pages } = usePage(sorted.length);
  let rank = 0;
  return (
    <section className={styles.board}>
      <h1>
        {final ? "Итоги игры" : title}{" "}
        {pages > 1 && (
          <small>
            {page + 1} / {pages}
          </small>
        )}
      </h1>
      <ol>
        {sorted.map((team, index) => {
          if (!index || points(team) !== points(sorted[index - 1])) rank = index + 1;
          if (Math.floor(index / 8) !== page) return null;
          return (
            <li key={team.id} data-leader={rank === 1}>
              <strong key={rank}>{rank}</strong>
              <i style={{ backgroundColor: team.color }} />
              <b>{team.name}</b>
              {rank === 1 && <Trophy aria-label={final ? "Победитель" : "Лидер"} />}
              <strong key={"points-" + points(team)}>{points(team)}</strong>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Lobby({ view }: { view: Screen | Session }) {
  const { page, pages } = usePage(view.teams.length);
  return (
    <section className={styles.waiting}>
      <Deco />
      <h1>{view.name}</h1>
      <p>
        {view.testing ? "Проверка кнопок" : "Игра скоро начнётся"}{" "}
        {pages > 1 && (
          <small>
            {page + 1} / {pages}
          </small>
        )}
      </p>
      <ul>
        {view.teams.slice(page * 8, page * 8 + 8).map((team) => (
          <li key={team.id} data-online={team.online}>
            <i style={{ backgroundColor: team.color }} />
            <b>{team.name}</b>
            <span>{team.online ? "Готовы" : "Ожидание"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Intro({ quiz }: { quiz: NonNullable<Screen["quiz"]> }) {
  return (
    <section className={styles.intro}>
      {quiz.coverImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={quiz.coverImage} alt="" />
      )}
      <div>
        <Deco />
        <h1>{quiz.title}</h1>
        <p>
          Вопросов · {quiz.count} &nbsp; / &nbsp; +{pointsText(quiz.points)} за ответ
        </p>
      </div>
    </section>
  );
}

function Signal({ view }: { view: Screen | Session }) {
  const find = (id: string | null) => view.teams.find((t) => t.id === id);
  const current = find(view.currentTeamId);
  const winner = find(view.winnerTeamId);
  const [miss, setMiss] = useState<string | null>(null);
  useEffect(() => {
    setMiss(view.wrongTeamId);
    if (!view.wrongTeamId) return;
    const timer = setTimeout(() => setMiss(null), 1200);
    return () => clearTimeout(timer);
  }, [view.wrongTeamId]);
  const wrong = find(miss);
  if (view.status === "paused") return <>Пауза</>;
  if (winner)
    return (
      <div className={styles.success}>
        <b>{winner.name}</b> Правильно · +{pointsText(view.awardedPoints)}
      </div>
    );
  if (view.phase === "revealed") return <>Ответ раскрыт</>;
  if (wrong && miss === view.wrongTeamId)
    return (
      <div className={styles.miss}>
        <b>{wrong.name}</b>Неправильно
      </div>
    );
  if (current)
    return (
      <>
        ОТВЕЧАЕТ КОМАНДА <b style={{ "--team": current.color } as React.CSSProperties}>{current.name}</b>
      </>
    );
  if (view.phase === "open") return <>Ожидаем ответы команд</>;
  return <>Приём завершён</>;
}

export function Presentation({
  view,
  children,
  tools,
}: {
  view: Screen | Session;
  children?: ReactNode;
  tools?: ReactNode;
}) {
  const final = ["completed", "cancelled"].includes(view.status);
  const results = final ? "session" : (view.results as ScoreMode | null);
  const progress = !!view.question && !results;
  return (
    <>
      <header>
        <strong>{progress ? view.questionIndex + 1 + " / " + view.quiz?.count : "CinemaMusic Quiz"}</strong>
        <b>{progress ? view.quiz?.title : results ? view.name : ""}</b>
        {tools}
        {progress && (
          <progress value={view.questionIndex + 1} max={view.quiz?.count} aria-label="Прогресс темы" />
        )}
      </header>
      {view.question && !final && children}
      {results ? (
        <Results key={results} mode={results} teams={view.teams} final={final} />
      ) : (
        !view.question &&
        (view.phase === "intro" && view.quiz ? <Intro quiz={view.quiz} /> : <Lobby view={view} />)
      )}
      <footer aria-live="polite">
        {final ? (
          "Игра завершена"
        ) : results ? (
          view.quiz?.title
        ) : progress ? (
          <Signal key={view.roundId} view={view} />
        ) : null}
      </footer>
    </>
  );
}

// A silent rendering of the same presentation. Video and audio never mount a media element here.
export default function Preview({ state }: { state: Session }) {
  const item = state.question;
  const answer = state.phase === "revealed" ? item?.answer : undefined;
  const Icon = item?.mediaType === "audio" ? AudioLines : Film;
  return (
    <div className={styles.preview} aria-label="Предпросмотр игрового экрана">
      <div className={styles.screen}>
        <Presentation view={state}>
          {item && !state.results && (
            <section className={styles.sample}>
              {item.mediaType === "text" ? (
                <DescriptionStage description={item.title ?? ""} answer={answer} />
              ) : (
                <>
                  {item.mediaType === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.mediaFilePath ?? undefined} alt="Вопрос" />
                  ) : (
                    <Icon />
                  )}
                  {answer && <b>{answer}</b>}
                </>
              )}
            </section>
          )}
        </Presentation>
      </div>
    </div>
  );
}
