"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Square, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useVolume } from "./useQuiz";

type Duration = 1 | 3 | 5 | 10;
export type AudioProps = { src: string; start: number; segments?: Partial<Record<Duration, string | null>> };
export type VideoProps = { src: string; start: number; end: number };

export function SegmentPlayer(props: AudioProps | VideoProps) {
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
  useEffect(() => {
    const media = ref.current!;
    media.volume = volume.level;
    media.muted = volume.muted;
  }, [volume.level, volume.muted]);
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
  function run(restart: boolean, d: Duration = duration) {
    const media = ref.current!;
    const id = ++request.current;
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
      visualize(url);
    }
    choose(d);
    if (media.getAttribute("src") !== url || media.error) {
      media.src = url;
      media.load();
    }
    if (restart || media.ended || media.currentTime < from || media.currentTime >= (video ? end : from + d)) {
      media.currentTime = from;
      update(0);
    }
    message("Загрузка…");
    void media.play().catch(() => {
      if (request.current === id) message("Не удалось запустить. Повторите попытку");
    });
  }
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
      <button data-key="KeyM" aria-label="Без звука" aria-pressed={volume.muted} onClick={volume.toggle}>
        {volume.muted ? <VolumeX /> : <Volume2 />}
      </button>
      <input
        type="range"
        min="0"
        max="1"
        step=".01"
        aria-label="Громкость"
        value={volume.level}
        onChange={(e) => volume.change(Number(e.target.value))}
      />
    </div>
  );
  const notice = status && <span role="status">{status}</span>;
  if (video)
    return (
      <>
        <video
          {...events}
          playsInline
          disablePictureInPicture
          preload="auto"
          src={props.src + "#t=" + start + "," + end}
          onLoadedMetadata={(e) => {
            e.currentTarget.currentTime = start;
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
        {controls}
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
      <div className="transport">
        {([1, 3, 5, 10] as const).map((d) => (
          <button key={d} data-key={"Digit" + (d % 10)} aria-pressed={d === duration} onClick={() => run(true, d)}>
            <Play />
            {d} с
          </button>
        ))}
      </div>
      {controls}
    </div>
  );
}
