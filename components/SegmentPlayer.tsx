"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pause, Play, Square, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useVolume } from "./useQuiz";

type Duration = 1 | 3 | 5 | 10;
export type AudioProps = { src: string; start: number; segments?: Partial<Record<Duration, string | null>> };
export type VideoProps = {
  src: string;
  start: number;
  end: number;
  videoMuted?: boolean;
  videoUnmuteOnAnswer?: boolean;
  revealed?: boolean;
};

export type MediaCommand = {
  id: string;
  action: "play" | "pause" | "stop";
  at: number;
  muted: boolean;
  position: number;
  duration: Duration;
};

export type MediaReport = {
  playback: "ready" | "loading" | "playing" | "paused" | "ended" | "blocked" | "error";
  position: number;
  duration: number;
  muted: boolean;
  volume: number;
  error?: string;
};
type DisplayControl = {
  command: (MediaCommand & { volume?: number }) | null;
  serverTime: number;
  onStatus?: (report: MediaReport) => void;
};

export function SegmentPlayer(props: (AudioProps | VideoProps) & { remote?: DisplayControl }) {
  const { remote } = props;
  const [blocked, setBlocked] = useState(false);
  const remotePosition = useRef(0);
  const video = "end" in props;
  const [duration, choose] = useState<Duration>(1);
  const [playing, play] = useState(false);
  const [elapsed, update] = useState(0);
  const [status, message] = useState(video ? "Загрузка…" : "");
  const ref = useRef<HTMLMediaElement | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  const context = useRef<AudioContext>();
  const analyser = useRef<AnalyserNode>();
  const volume = useVolume();
  const segment = !video && props.segments?.[duration];
  const start = segment ? 0 : props.start;
  const end = video ? props.end : start + duration;
  const length = end - start;
  const request = useRef(0);
  const answerPlayback = !!(video && props.videoMuted && props.videoUnmuteOnAnswer && props.revealed);
  const locked = !!(video && props.videoMuted && !answerPlayback);
  const muted = locked || (remote ? !!remote.command?.muted : volume.muted);
  const level = remote ? remote.command?.volume ?? 1 : volume.level;
  const wasAnswer = useRef(false);

  const controlled = !!remote;
  const startPlayback = useCallback((media: HTMLMediaElement) => {
    const id = ++request.current;
    message("Загрузка…");
    void media.play().catch((error) => {
      if (request.current !== id) return;
      play(false);
      if (controlled && error.name === "NotAllowedError") {
        setBlocked(true);
        message("");
      } else message("Не удалось запустить. Повторите попытку");
    });
  }, [controlled]);

  useLayoutEffect(() => {
    const media = ref.current!;
    // Restart only on reveal, never on a volume change or a re-render.
    const restart = !controlled && answerPlayback && !wasAnswer.current;
    wasAnswer.current = answerPlayback;
    if (restart) {
      media.pause();
      media.currentTime = start;
      update(0);
    }
    // Some mobile browsers reserve volume for the physical controls.
    try { media.volume = level; } catch { /* Report the actual level below. */ }
    media.muted = muted;
    if (restart && end > start) startPlayback(media);
  }, [answerPlayback, muted, level, start, end, controlled, startPlayback]);
  useEffect(() => {
    const media = ref.current!;
    const pending = request;
    return () => {
      pending.current++;
      media.pause();
      if (!media.isConnected) {
        media.removeAttribute("src");
        media.load();
      }
      void context.current?.close();
    };
  }, []);
  function visualize(url: string) {
    if (
      video ||
      !window.AudioContext ||
      [url, props.src, ...Object.values(props.segments ?? {})].some(
        (path) => path && new URL(path, location.href).origin !== location.origin,
      ) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    try {
      if (!context.current) {
        const ctx = new AudioContext();
        context.current = ctx;
        const node = ctx.createAnalyser();
        node.fftSize = 256;
        const source = ctx.createMediaElementSource(ref.current!);
        source.connect(ctx.destination);
        source.connect(node);
        analyser.current = node;
      }
      void context.current.resume().catch(() => {});
    } catch {
      /* Decorative bars still work without Web Audio */
    }
  }
  function stop() {
    request.current++;
    const media = ref.current!;
    media.pause();
    if (media.readyState) media.currentTime = start;
    update(0);
    play(false);
    message("");
  }
  function run(restart: boolean, d: Duration = duration, position?: number, paused = false) {
    const media = ref.current!;
    const clip = !video && props.segments?.[d];
    const url = video ? props.src + "#t=" + start + "," + end : clip || props.src;
    const from = clip ? 0 : props.start;
    if (video && end <= from) {
      message("Неверные границы фрагмента");
      return;
    }
    if (!video) {
      // Cancel pending playback before seeking, even when durations share a file.
      if (restart) media.pause();
      if (!remote) visualize(url);
    }
    choose(d);
    if (media.getAttribute("src") !== url || media.error) {
      media.src = url;
      media.load();
    }
    if (position !== undefined) {
      remotePosition.current = position;
      media.currentTime = from + position;
      update(position);
    } else if (restart || media.ended || media.currentTime < from || media.currentTime >= (video ? end : from + d)) {
      media.currentTime = from;
      update(0);
    }
    media.muted = muted;
    if (!paused) startPlayback(media);
  }
  useLayoutEffect(() => {
    if (!remote) return;
    // A buzz changes the snapshot, never the playback command. Only a new
    // command (or remount after a refresh) can change the playhead.
    const cmd = remote.command;
    const media = ref.current!;
    setBlocked(false);
    request.current++;
    media.pause();
    const d = cmd?.duration ?? 5;
    choose(d);
    const limit = video ? length : d;
    const elapsed = cmd?.action === "play" ? Math.max(0, remote.serverTime - cmd.at) / 1000 : 0;
    const position = (cmd?.position ?? 0) + elapsed;
    if (!cmd || cmd.action === "stop" || position >= limit) {
      remotePosition.current = 0;
      stop();
      return;
    }
    run(true, d, position, cmd.action === "pause");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote?.command?.id]);
  // Measure the element, not the requested state. Transitions are immediate,
  // while playhead updates are limited to twice per second.
  const notify = remote?.onStatus;
  const command = remote?.command;
  useEffect(() => {
    if (!notify) return;
    const media = ref.current!;
    function sample() {
      const position = Math.min(length, Math.max(0, media.currentTime - start));
      const failed = !!media.error || status.startsWith("Не");
      const playback = blocked ? "blocked" : failed ? "error"
        : media.ended || (length > 0 && position >= length - 0.02 && media.paused) ? "ended"
        : status || (!media.paused && media.readyState < 2) ? "loading"
        : !media.paused ? "playing" : command?.action === "pause" ? "paused" : "ready";
      notify?.({playback, position, duration: length, volume: media.volume, muted: media.muted,
        error: failed ? status || "Не удалось загрузить медиа" : undefined});
    }
    sample();
    const events = ["ended", "seeked", "volumechange", "pause", "playing", "error"];
    events.forEach(event => media.addEventListener(event, sample));
    const timer = playing ? window.setInterval(sample, 500) : undefined;
    return () => {
      events.forEach(event => media.removeEventListener(event, sample));
      window.clearInterval(timer);
    };
  }, [notify, command?.id, command?.action, start, length, playing, status, blocked]);
  useEffect(() => {
    if (!playing) return;
    const media = ref.current!;
    const samples = new Uint8Array(128);
    let frame = 0;
    function tick() {
      if (media.currentTime >= end) {
        media.pause();
        if (media.currentTime > end) media.currentTime = end;
        update(length);
        return;
      }
      update(Math.max(0, media.currentTime - start));
      if (analyser.current && bars.current) {
        analyser.current.getByteFrequencyData(samples);
        Array.from(bars.current.children).forEach((el, i) => {
          (el as HTMLElement).style.height = 8 + samples[i * 2] / 3 + "%";
        });
      }
    }
    function draw() {
      tick();
      if (!media.paused) frame = requestAnimationFrame(draw);
    }
    draw();
    const interval = window.setInterval(tick, 40);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
    };
  }, [playing, start, end, length]);
  const events = {
    ref: (node: HTMLMediaElement | null) => {
      ref.current = node;
    },
    onPlaying: () => {
      if (ref.current?.paused) return;
      play(true);
      message("");
    },
    onPause: () => {
      // A queued pause from the previous clip can arrive after play().
      if (ref.current?.paused) play(false);
    },
    onWaiting: () => message("Загрузка…"),
    onCanPlay: () => message(""),
    onEnded: () => {
      play(false);
      update(length);
    },
    onError: () => message("Не удалось загрузить медиа"),
  };
  const toggle = (
    <button
      data-key="KeyP"
      aria-label={playing ? "Пауза" : "Играть"}
      onClick={() => (playing ? ref.current?.pause() : run(false))}
    >
      {playing ? <Pause /> : <Play />}
    </button>
  );
  const controls = (
    <div className={playing ? "transport tools playing" : "transport tools"}>
      {toggle}
      <button data-key="KeyR" aria-label="Повтор" onClick={() => run(true)}>
        <RotateCcw />
      </button>
      {video ? (
        <>
          <time>{elapsed.toFixed(1)}</time>
          <progress aria-label="Фрагмент" max={Math.max(0.01, length)} value={elapsed} />
          <time>−{Math.max(0, length - elapsed).toFixed(1)}</time>
        </>
      ) : (
        <button aria-label="Стоп" onClick={stop}>
          <Square />
        </button>
      )}
      <button data-key="KeyM" aria-label="Без звука" disabled={locked} aria-pressed={muted} onClick={volume.toggle}>
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
      <input
        type="range"
        min="0"
        max="1"
        step=".01"
        aria-label="Громкость"
        disabled={locked}
        value={volume.level}
        onChange={(e) => volume.change(Number(e.target.value))}
      />
    </div>
  );
  const notice = blocked ? (
    <button className="display-unlock" onClick={() => {
      setBlocked(false);
      run(true, duration, remotePosition.current);
    }}>Разрешить воспроизведение</button>
  ) : status && <span role="status">{status}</span>;
  if (video)
    return (
      <>
        <video
          {...events}
          onVolumeChange={(e) => {
            if (locked && !e.currentTarget.muted) e.currentTarget.muted = true;
          }}
          playsInline
          disablePictureInPicture
          preload="auto"
          src={props.src + "#t=" + start + "," + end}
          onLoadedMetadata={(e) => {
            e.currentTarget.currentTime = start + remotePosition.current;
          }}
          onSeeking={(e) => {
            const m = e.currentTarget;
            if (start < m.duration && (m.currentTime < start || m.currentTime > end)) {
              m.pause();
              m.currentTime = start;
            }
          }}
          onTimeUpdate={(e) => {
            const m = e.currentTarget;
            if (m.currentTime >= end) {
              m.pause();
              update(length);
            }
          }}
        />
        {notice}
        {!remote && controls}
      </>
    );
  return (
    <div className={playing ? "music sounding" : "music"}>
      <audio {...events} preload="none" />
      <div ref={bars} className={"bars " + (playing && !analyser.current ? "pulse" : "")}>
        {Array.from({ length: 48 }, (_, i) => (
          <i key={i} style={{ height: 15 + ((i * 37) % 77) + "%", animationDelay: i * 35 + "ms" }} />
        ))}
      </div>
      <strong>
        {Math.max(0, length - elapsed)
          .toFixed(1)
          .replace(".", ",")}{" "}
        с
      </strong>
      {notice}
      {!remote && <div className="transport">
        {([1, 3, 5, 10] as const).map((d) => (
          <button key={d} data-key={"Digit" + (d % 10)} aria-pressed={d === duration} onClick={() => run(true, d)}>
            <Play />
            {d} с
          </button>
        ))}
      </div>}
      {!remote && controls}
    </div>
  );
}
