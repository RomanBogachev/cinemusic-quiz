"use client";

import { Maximize2, MonitorPlay } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Deco } from "@/components/Deco";
import { DescriptionStage } from "@/components/DescriptionStage";
import { ImageViewer } from "@/components/ImageViewer";
import type { PlayerQuestion } from "@/components/QuestionPlayer";
import { SegmentPlayer, type MediaReport } from "@/components/SegmentPlayer";
import { useGame, type DisplayStatus } from "@/lib/useGame";
import { Presentation, type Screen } from "./Preview";
import styles from "./display.module.css";

function Stage({
  view,
  item,
  onStatus,
}: {
  view: Screen;
  item: PlayerQuestion;
  onStatus: (value: MediaReport) => void;
}) {
  const answer = view.phase === "revealed" ? item.answer : undefined;
  if (item.mediaType === "text") {
    return (
      <section className="description-stage">
        <DescriptionStage description={item.title ?? ""} answer={answer} />
      </section>
    );
  }
  const remote = { command: view.media, serverTime: view.serverTime, onStatus };
  return (
    <section className={answer ? "stage revealed " + item.mediaType : "stage"}>
      <div className="media-area">
        {item.mediaType === "image" ? (
          <ImageViewer src={item.mediaFilePath} />
        ) : item.mediaType === "audio" ? (
          <SegmentPlayer
            src=""
            start={0}
            remote={remote}
            segments={{
              1: item.audioOnePath,
              3: item.audioThreePath,
              5: item.audioFivePath,
              10: item.audioTenPath,
            }}
          />
        ) : (
          <SegmentPlayer
            src={item.mediaFilePath}
            start={item.videoStart ?? 0}
            end={item.videoEnd ?? 0}
            remote={remote}
            videoMuted={item.videoMuted}
            videoUnmuteOnAnswer={item.videoUnmuteOnAnswer}
            revealed={!!answer}
          />
        )}
      </div>
      {answer && (
        <div className="answer" role="status" tabIndex={0}>
          <div>
            <p>Правильный ответ</p>
            <Deco />
            <h1 style={{ fontSize: answer.length > 60 ? "clamp(1.5rem,5vmin,9rem)" : undefined }}>
              {answer}
            </h1>
          </div>
        </div>
      )}
    </section>
  );
}

function useScreenPower(active: boolean) {
  const [wakeLock, setLock] = useState(false);
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    async function acquire() {
      if (document.hidden || disposed || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (disposed || document.hidden || (lock && !lock.released))
          return void next.release().catch(() => {});
        lock = next;
        setLock(!next.released);
        next.addEventListener(
          "release",
          () => {
            if (lock === next && !disposed) setLock(false);
          },
          { once: true },
        );
      } catch {
        if (!disposed) setLock(false);
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
      setLock(false);
    };
  }, [active]);
  return wakeLock;
}

function maximize() {
  if (!document.fullscreenElement && document.fullscreenEnabled)
    void document.documentElement.requestFullscreen().catch(() => {});
}

const ready: MediaReport = { playback: "ready", position: 0, duration: 0, volume: 1, muted: false };
type Snapshot = Screen & { version: number };

function Live({
  view,
  report,
  fullscreen,
  wakeLock,
}: {
  view: Snapshot;
  report: (status: DisplayStatus) => void;
  fullscreen: boolean;
  wakeLock: boolean;
}) {
  // This component remounts on every socket connection. History restores
  // a paused playhead. Only a new transport command may start playback.
  const [initial] = useState(() => view.media);
  const media = view.media;
  const command =
    media && initial?.id === media.id && media.action === "play"
      ? { ...media, action: "pause" as const, position: initial.checkpoint ?? initial.position }
      : media;
  const roundId = view.roundId,
    mediaId = media?.id ?? null;
  const [sample, setSample] = useState<{ roundId: string; mediaId: string | null; value: MediaReport }>();
  const onStatus = useCallback(
    (value: MediaReport) => setSample({ roundId, mediaId, value }),
    [roundId, mediaId],
  );
  const match = sample?.roundId === roundId && sample.mediaId === mediaId;
  const player = ["video", "audio"].includes(view.question?.mediaType ?? "");
  useEffect(() => {
    if (!match && player) return;
    report({ ...(match ? sample.value : ready), active: true, fullscreen, wakeLock, roundId, mediaId });
  }, [report, match, sample, player, fullscreen, wakeLock, roundId, mediaId, view.version]);
  return (
    <main
      className={"game " + styles.screen}
      onErrorCapture={(e) => {
        if (e.target instanceof HTMLImageElement)
          onStatus({ ...ready, playback: "error", error: "Не удалось загрузить изображение" });
      }}
      onLoadCapture={(e) => {
        if (e.target instanceof HTMLImageElement) onStatus(ready);
      }}
    >
      <Presentation
        view={view}
        tools={
          !fullscreen && document.fullscreenEnabled ? (
            <div className="settings">
              <button className={styles.full} aria-label="На весь экран" onClick={maximize}>
                <Maximize2 />
              </button>
            </div>
          ) : null
        }
      >
        {view.question && (
          <Stage key={roundId} view={{ ...view, media: command }} item={view.question} onStatus={onStatus} />
        )}
      </Presentation>
    </main>
  );
}

export default function GameDisplay() {
  const { state, connected, error, report, connection } = useGame<Snapshot>("display");
  const [active, setActive] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const finished = state?.status === "completed" || state?.status === "cancelled";
  const wakeLock = useScreenPower(active && !finished && !!state);
  useEffect(() => {
    function sync() {
      setFullscreen(!!document.fullscreenElement);
    }
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  useEffect(() => {
    if (state && connected && !active)
      report({
        ...ready,
        active: false,
        fullscreen,
        wakeLock,
        playback: "idle",
        roundId: state.roundId,
        mediaId: state.media?.id ?? null,
      });
  }, [state, connected, active, fullscreen, wakeLock, report]);
  function activate() {
    // Request both permissions synchronously within the user's gesture.
    try {
      if (window.AudioContext) {
        const context = new AudioContext();
        void context
          .resume()
          .finally(() => context.close())
          .catch(() => {});
      }
    } catch {
      /* SegmentPlayer handles browsers requiring per-element approval. */
    }
    maximize();
    setActive(true);
  }
  if (!state || (!connected && !finished))
    return (
      <main className="game">
        <section className="finish">
          <Deco />
          <h1>{error || (state ? "Переподключение…" : "Подключение к игре…")}</h1>
        </section>
      </main>
    );
  if (!active && !finished)
    return (
      <main className={"game " + styles.activate}>
        <section className="finish">
          <strong>CINEMAMUSIC QUIZ</strong>
          <Deco />
          <h1>{state.name}</h1>
          <button onClick={activate}>
            <MonitorPlay />
            Активировать игровой экран
          </button>
        </section>
      </main>
    );
  return <Live key={connection} view={state} report={report} fullscreen={fullscreen} wakeLock={wakeLock} />;
}
