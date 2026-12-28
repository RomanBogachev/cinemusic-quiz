"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CircleDot, Clock3, Hand, Hourglass, Trophy, WifiOff, X } from "lucide-react";
import { useGame } from "@/lib/useGame";
import styles from "./buzzer.module.css";

function useScreenLock(active: boolean) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    setHeld(false);
    if (!active || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    async function acquire() {
      if (document.hidden || (lock && !lock.released)) return;
      try {
        const candidate = await navigator.wakeLock.request("screen");
        if (disposed || document.hidden || (lock && !lock.released)) {
          await candidate.release();
          return;
        }
        lock = candidate;
        setHeld(!lock.released);
        lock.addEventListener("release", () => {
          if (!disposed && candidate === lock) setHeld(false);
        }, { once: true });
      } catch {
        // A visible tab can still be denied a lock by the OS or browser.
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    window.addEventListener("focus", acquire);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", acquire);
      window.removeEventListener("focus", acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
  return active && held;
}

type TeamView = {
  status: string;
  phase: string;
  roundId: string | null;
  testing: boolean;
  testCount: number;
  isCurrent: boolean;
  team: { name: string; color: string; points: number };
  buzz: { position: number; status: string } | null;
};

function indicator(state: TeamView | null, connected: boolean, pending: boolean) {
  if (!state) return { text: "Подключение к игре", icon: Hourglass };
  if (state.status === "completed" || state.status === "cancelled") return { text: "Игра завершена", icon: Trophy };
  if (!connected) return { text: "Переподключение", icon: WifiOff, tone: "lost" };
  if (state.status === "paused") return { text: "Пауза", icon: Clock3 };
  if (state.buzz?.status === "correct") return { text: "ПРАВИЛЬНО", icon: Check, tone: "correct" };
  if (state.buzz?.status === "wrong") return { text: "НЕПРАВИЛЬНО", icon: X, tone: "wrong" };
  if (state.buzz?.status === "blocked") return { text: "Ответ принят другой командой", icon: Clock3 };
  const playable = state.status === "active" && ["open", "answering"].includes(state.phase);
  if (playable && state.isCurrent) return { text: "ВАШ ОТВЕТ", icon: Hand, tone: "active" };
  if (playable && state.buzz) return { text: "ВЫ В ОЧЕРЕДИ · №" + state.buzz.position, icon: Clock3, tone: "queue" };
  if (playable || (state.testing && state.status === "lobby")) {
    if (pending) return { text: "Регистрация нажатия", icon: Hourglass };
    return { text: "ОТВЕТИТЬ", icon: CircleDot, tone: "ready" };
  }
  return {
    text: ["closed", "revealed", "completed"].includes(state.phase)
      ? "Ожидайте следующего вопроса" : "Ожидайте начала вопроса",
    icon: Clock3,
  };
}

export default function BuzzerPage() {
  const { state, connected, error, send, rtt } = useGame<TeamView>("team");
  const view: TeamView | null = state;
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const busy = useRef(false);
  const finished = view?.status === "completed" || view?.status === "cancelled";
  const active = connected && !!view && !finished;
  const held = useScreenLock(active);
  const { text, icon: Icon, tone } = !view && error
    ? { text: "Нет подключения", icon: WifiOff, tone: "lost" }
    : indicator(view, connected, pending);
  const ready = tone === "ready";
  useEffect(() => {
    setNotice("");
  }, [connected, view?.roundId, view?.testing]);
  async function buzz() {
    if (!ready || busy.current || !view) return;
    busy.current = true;
    setPending(true);
    setNotice("");
    try {
      await send({ type: "buzz", roundId: view.roundId });
      navigator.vibrate?.(45);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Нет подтверждения нажатия");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.code !== "Space" && event.key !== " ") return;
      event.preventDefault();
      if (!event.repeat) void buzz();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  return (
    <main className={"quiz-shell " + styles.shell} style={{ "--team": view?.team.color ?? "#d9b875" } as React.CSSProperties}>
      <header>
        <div className={styles.connection} data-connected={connected}>
          {finished ? "Игра завершена" : connected ? "Подключено" : view ? "Нет связи" : "CinemaMusic Quiz"}
          {active && rtt > 0 && " · " + Math.round(rtt) + " мс"}
        </div>
        {view && <>
          <h1>{view.team.name}</h1>
          <p>Всего очков <strong>{view.team.points}</strong></p>
        </>}
      </header>
      <section className={styles.pad}>
        <button
          className={styles.button}
          type="button"
          disabled={!ready}
          data-tone={tone}
          aria-live="polite"
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0) void buzz();
          }}
          onClick={(event) => { if (!event.detail) void buzz(); }}
        >
          <Icon aria-hidden="true" strokeWidth={1.6} />
          <span>{text}</span>
        </button>
      </section>
      <footer>
        {view?.testing && active && <strong aria-live="polite">Проверка кнопок · Принято {view.testCount || 0}</strong>}
        {!finished && (error || notice) && <p role="alert">{error || notice}</p>}
        {active && <p>{held ? "Экран остаётся включённым" : "Экран может погаснуть. Отключите автоблокировку в настройках устройства."}</p>}
      </footer>
    </main>
  );
}
