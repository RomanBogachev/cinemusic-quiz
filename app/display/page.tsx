"use client";

import { Maximize2, Minimize2, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { Deco } from "@/components/Deco";
import { DescriptionStage } from "@/components/DescriptionStage";
import { ImageViewer } from "@/components/ImageViewer";
import type { PlayerQuestion } from "@/components/QuestionPlayer";
import { SegmentPlayer, type MediaCommand } from "@/components/SegmentPlayer";
import { useQuizResources } from "@/components/useQuiz";
import { useGame } from "@/lib/useGame";
import styles from "./display.module.css";

type Player = {
  id: string;
  name: string;
  color: string;
  points: number;
  quizPoints: number;
  sessionPoints: number;
};
type ScoreMode = "quiz" | "session" | "total";
type Screen = {
  name: string;
  status: string;
  testing: boolean;
  teams: Player[];
  quiz: { title: string; count: number } | null;
  questionIndex: number;
  question: PlayerQuestion | null;
  roundId: string;
  phase: string;
  currentTeamId: string | null;
  results: ScoreMode | null;
  media: MediaCommand | null;
  serverTime: number;
};

function Results({ mode, teams }: { mode: ScoreMode; teams: Player[] }) {
  const title = { quiz: "Результаты квиза", session: "Результаты игры", total: "Общий рейтинг" }[mode];
  const points = (t: Player) => mode === "total" ? t.points : mode === "quiz" ? t.quizPoints : t.sessionPoints;
  const sorted = [...teams].sort((a, b) => points(b) - points(a) || a.name.localeCompare(b.name, "ru"));
  // Rotate long rankings so teams below the fold are visible on unattended TVs.
  const [page, setPage] = useState(0);
  const pages = Math.ceil(teams.length / 8);
  useEffect(() => {
    if (pages <= 1) return;
    const timer = window.setInterval(() => setPage((p) => (p + 1) % pages), 8500);
    return () => clearInterval(timer);
  }, [pages]);
  let rank = 0;
  return (
    <section className={styles.board}>
      <h1>{title} {pages > 1 && <small>{page + 1} / {pages}</small>}</h1>
      <ol>
        {sorted.map((team, index) => {
          if (!index || points(team) !== points(sorted[index - 1])) rank = index + 1;
          if (Math.floor(index / 8) !== page) return null;
          return (
            <li key={team.id} data-leader={rank === 1}>
              <strong>{rank}</strong>
              <i style={{ backgroundColor: team.color }} />
              <b>{team.name}</b>
              {rank === 1 && <Trophy aria-label="Лидер" />}
              <strong>{points(team)}</strong>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Stage({ view, item }: { view: Screen; item: PlayerQuestion }) {
  const answer = view.phase === "revealed" ? item.answer : undefined;
  if (item.mediaType === "text") {
    return (
      <section className="description-stage">
        <DescriptionStage description={item.title ?? ""} answer={answer} />
      </section>
    );
  }
  const remote = { command: view.media, serverTime: view.serverTime };
  return (
    <section className={answer ? "stage revealed " + item.mediaType : "stage"}>
      <div className="media-area">
        {item.mediaType === "image" ? (
          <ImageViewer src={item.mediaFilePath} />
        ) : item.mediaType === "audio" ? (
          <SegmentPlayer src="" start={0} remote={remote} segments={{
            1: item.audioOnePath, 3: item.audioThreePath, 5: item.audioFivePath, 10: item.audioTenPath,
          }} />
        ) : (
          <SegmentPlayer src={item.mediaFilePath} start={item.videoStart ?? 0} end={item.videoEnd ?? 0}
            remote={remote} videoMuted={item.videoMuted} videoUnmuteOnAnswer={item.videoUnmuteOnAnswer}
            revealed={!!answer} />
        )}
      </div>
      {answer && (
        <div className="answer" role="status" tabIndex={0}>
          <div>
            <p>Правильный ответ</p>
            <Deco />
            <h1 style={{ fontSize: answer.length > 60 ? "clamp(1.5rem,5vmin,9rem)" : undefined }}>{answer}</h1>
          </div>
        </div>
      )}
    </section>
  );
}

function Fullscreen() {
  const [supported, setSupported] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    setSupported(!!document.fullscreenEnabled);
    function sync() { setFull(!!document.fullscreenElement); }
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  if (!supported) return null;
  return (
    <button aria-label={full ? "Выйти из полного экрана" : "На весь экран"}
      onClick={async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        } catch { setSupported(false); }
      }}>
      {full ? <Minimize2 /> : <Maximize2 />}
    </button>
  );
}

export default function GameDisplay() {
  const { state, connected, error } = useGame<Screen>("display");
  const view: Screen | null = state;
  const finished = view?.status === "completed" || view?.status === "cancelled";
  useQuizResources(!!view && connected && !finished);
  if (!view || (!connected && !finished)) return (
    <main className="game">
      <section className="finish">
        <Deco />
        <h1>{error || (view ? "Переподключение…" : "Подключение к игре…")}</h1>
      </section>
    </main>
  );
  const current = view.teams.find((team) => team.id === view.currentTeamId);
  const results = view.results;
  const progress = view.quiz && view.question && !results;
  const caption = finished ? "Игра завершена" : view.testing ? "Проверка кнопок" :
    view.status === "paused" ? "Пауза" : view.phase === "waiting" && view.question ? "Ожидайте сигнала ведущего" :
    view.question ? "Ожидайте следующего вопроса" : "Ожидайте начала вопроса";
  return (
    <main className={"game " + styles.screen}>
      <header>
        <strong>{progress ? (view.questionIndex + 1) + " / " + view.quiz!.count : "CinemaMusic Quiz"}</strong>
        <b>{view.quiz?.title || view.name}</b>
        <div className="settings"><Fullscreen /></div>
        {progress && <progress value={view.questionIndex + 1} max={view.quiz!.count} aria-label="Прогресс темы" />}
      </header>
      {view.question && !finished ? <Stage key={view.roundId} view={view} item={view.question} /> : (
        <section className={styles.waiting}>
          <Deco />
          <h1>{view.name}</h1>
        </section>
      )}
      {results && <Results key={results} mode={results} teams={view.teams} />}
      <footer aria-live="polite">
        {finished || view.status === "paused" ? caption : results ? view.name : current && view.phase === "answering" ? (
          <>
            ОТВЕЧАЕТ КОМАНДА
            <b style={{ "--team": current.color } as React.CSSProperties}>{current.name}</b>
          </>
        ) : view.phase === "open" ? "Принимаем ответы" : caption}
      </footer>
    </main>
  );
}
