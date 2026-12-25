"use client";

import { DescriptionStage } from "./DescriptionStage";
import { Deco } from "./Deco";
import Link from "next/link";
import { read, save, useQuizResources } from "./useQuiz";
import { restoreQuiz } from "./restoreQuiz";
import { RotateCcw, ArrowLeft, ArrowRight, Eye, EyeOff, Maximize2, Minimize2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioSegmentPlayer } from "@/components/AudioSegmentPlayer";
import { ImageViewer } from "@/components/ImageViewer";
import { VideoSegmentPlayer } from "@/components/VideoSegmentPlayer";
import type { QuestionMediaType } from "@/lib/types";

export type PlayerQuestion = {
  id: string;
  title: string | null;
  answer?: string;
  mediaType: QuestionMediaType;
  mediaFilePath: string;
  audioStart: number | null;
  audioOnePath: string | null;
  audioThreePath: string | null;
  audioFivePath: string | null;
  audioTenPath: string | null;
  videoStart: number | null;
  videoEnd: number | null;
  videoMuted?: boolean;
  videoUnmuteOnAnswer?: boolean;
};

function shuffled<T>(items: T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const nextIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[nextIndex]] = [copy[nextIndex], copy[index]];
  }
  return copy;
}

const modes = ["Адаптивный", "Атмосферный", "Кинотеатр"];
export function QuestionPlayer({
  topicTitle,
  topicId,
  category,
  questions,
}: {
  topicTitle: string;
  topicId: string;
  category: string;
  questions: PlayerQuestion[];
}) {
  const [items, setItems] = useState<PlayerQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [round, newRound] = useState(0);
  const [ready, setReady] = useState(false);
  const [shown, show] = useState(false);
  const [answer, setAnswer] = useState("");
  const [failed, setFailed] = useState(false);
  const ticket = useRef(0);
  const revealing = useRef<number>();
  async function reveal() {
    if (!current || revealing.current === ticket.current) return;
    const seq = ++ticket.current;
    setFailed(false);
    if (shown) {
      show(false);
      return;
    }
    revealing.current = seq;
    try {
      const r = await fetch("/api/reveal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: current.id }),
      });
      if (!r.ok) throw Error();
      const result = await r.json();
      if (seq === ticket.current) {
        setAnswer(result.answer);
        show(true);
      }
    } catch {
      if (seq === ticket.current) setFailed(true);
    } finally {
      if (revealing.current === seq) revealing.current = undefined;
    }
  }
  const [mode, setMode] = useState(modes[0]);
  const [fullscreen, setFullscreen] = useState(false);
  const [supported, support] = useState(false);
  const [idle, setIdle] = useState(false);
  const root = useRef<HTMLElement>(null);
  const timer = useRef<number>();
  const key = "topic:" + topicId;
  const current = items[index];
  const description = category === "description";
  useQuizResources(!!current, items[index + 1]);
  useEffect(() => {
    const { order, position } = restoreQuiz(questions, read(key)) ?? { order: shuffled(questions), position: 0 };
    setItems(order);
    setIndex(position);
    setReady(true);
    const stored = read("mode");
    if (stored && modes.includes(stored)) setMode(stored);
    support(!!document.fullscreenEnabled);
    function sync() {
      setFullscreen(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [questions, key]);
  useEffect(() => {
    if (ready) save(key, JSON.stringify({ ids: items.map((q) => q.id), index }));
  }, [items, index, key, ready]);
  const wake = useCallback(() => {
    clearTimeout(timer.current);
    setIdle(false);
    timer.current = window.setTimeout(() => setIdle(true), 1800);
  }, []);
  useEffect(() => {
    wake();
    return () => clearTimeout(timer.current);
  }, [wake, index, mode]);
  function move(i: number) {
    if (i >= 0 && i <= items.length) {
      ticket.current++;
      setFailed(false);
      show(false);
      setIndex(i);
    }
  }
  function restart() {
    newRound((r) => r + 1);
    setItems(shuffled(questions));
    move(0);
  }
  async function full() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen?.();
    } catch {
      support(false);
    }
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      wake();
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.defaultPrevented) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input,textarea,select,video,audio") ||
          (e.code === "Space" && target.closest("button,a")))
      )
        return;
      switch (e.code) {
        case "KeyF":
          void full();
          break;
        case "Escape":
          if (document.fullscreenElement) void full();
          break;
        case "ArrowRight":
          if (current) move(index + 1);
          break;
        case "ArrowLeft":
          move(index - 1);
          break;
        case "Space":
          if (current) void reveal();
          break;
        default: {
          const button = root.current?.querySelector<HTMLButtonElement>(
            'button[data-key="' + CSS.escape(e.code) + '"]',
          );
          if (!button) return;
          button.click();
        }
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  });
  const back = (
    <Link href={"/category/" + category}>
      <ArrowLeft />К темам
    </Link>
  );
  return (
    <main
      ref={root}
      className={
        "game " + (mode === modes[2] ? "cinema " : "") + (idle ? "idle " : "") + (mode === modes[1] ? "hall" : "")
      }
      onPointerMove={wake}
      onPointerDown={wake}
      onFocus={wake}
    >
      {!current ? (
        <section className="finish">
          <Deco />
          <h1>{!ready ? "Загрузка…" : items.length ? "Тема завершена" : "В этой карточке пока нет вопросов"}</h1>
          {!!items.length && (
            <>
              <p>Пройдено вопросов — {items.length}</p>
              <button className="reveal" onClick={restart}>
                Повторить тему
              </button>
            </>
          )}
          <Link href={"/category/" + category}>К выбору тем</Link>
        </section>
      ) : (
        <>
          <header className="tools">
            {back}
            <div className="topic" title={description ? topicTitle : [topicTitle, current.title].filter(Boolean).join(" · ")}>
              <b>{topicTitle}</b>
              <span>{(!description && current.title) || "\u00a0"}</span>
            </div>
            <div className="settings">
              <strong>
                {String(index + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
              </strong>
              <select
                aria-label="Режим отображения"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  save("mode", e.target.value);
                }}
              >
                {modes.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <button title="Начать заново" onClick={restart}>
                <RotateCcw />
              </button>
              {supported && (
                <button title={fullscreen ? "Выйти из полного экрана" : "На весь экран"} onClick={full}>
                  {fullscreen ? <Minimize2 /> : <Maximize2 />}
                </button>
              )}
            </div>
            <progress value={index + 1} max={items.length} aria-label="Прогресс темы" />
          </header>
          {description ? (
            <section className="description-stage">
              {failed && <p role="alert">Ответ недоступен. Повторите попытку.</p>}
              <DescriptionStage description={current.title ?? ""} answer={shown ? answer : undefined} />
            </section>
          ) : (
          <section className={shown ? "stage revealed " + current.mediaType : "stage"}>
            <div className="media-area" key={round + ":" + current.id}>
              {failed && <p role="alert">Ответ недоступен. Повторите попытку.</p>}
              {current.mediaType === "text" ? (
                <h2 className="max-w-3xl p-6 text-center text-3xl text-white">{current.title}</h2>
              ) : current.mediaType === "image" ? (
                <ImageViewer src={current.mediaFilePath} title={current.title} />
              ) : current.mediaType === "audio" ? (
                <AudioSegmentPlayer
                  src={current.mediaFilePath}
                  start={current.audioStart ?? 0}
                  segments={{
                    1: current.audioOnePath,
                    3: current.audioThreePath,
                    5: current.audioFivePath,
                    10: current.audioTenPath,
                  }}
                />
              ) : (
                <VideoSegmentPlayer
                  src={current.mediaFilePath}
                  start={current.videoStart ?? 0}
                  end={current.videoEnd ?? 0}
                  videoMuted={current.videoMuted}
                  videoUnmuteOnAnswer={current.videoUnmuteOnAnswer}
                  revealed={shown}
                />
              )}
            </div>
            {shown && (
              <div className="answer" role="status" tabIndex={0}>
                <div>
                  <p>Правильный ответ</p>
                  <Deco />
                  <h1 style={{ fontSize: answer.length > 60 ? "clamp(1.5rem,5vmin,9rem)" : undefined }}>{answer}</h1>
                </div>
              </div>
            )}
          </section>
          )}
          <footer>
            <button aria-label="Назад" disabled={!index} onClick={() => move(index - 1)}>
              <ArrowLeft />
              <span>Назад</span>
            </button>
            <button className="reveal" onClick={reveal}>
              {shown ? <EyeOff /> : <Eye />}
              {shown ? "Скрыть ответ" : "Показать ответ"}
            </button>
            <button aria-label={index + 1 === items.length ? "Завершить" : "Следующий"} onClick={() => move(index + 1)}>
              <span>{index + 1 === items.length ? "Завершить" : "Следующий"}</span>
              <ArrowRight />
            </button>
          </footer>
        </>
      )}
    </main>
  );
}
