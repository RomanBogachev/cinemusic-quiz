"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type VideoSegmentPlayerProps = {
  src: string;
  start: number;
  end: number;
};

function waitForSeek(video: HTMLVideoElement, seconds: number) {
  return new Promise<void>((resolve) => {
    const target = Math.max(0, seconds);
    if (Math.abs(video.currentTime - target) < 0.03 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", onSeeked);
      resolve();
    }, 800);
    const onSeeked = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      resolve();
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.currentTime = target;
  });
}

export function VideoSegmentPlayer({ src, start, end }: VideoSegmentPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const rafRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    clearRaf();
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = start;
    }
    setPlaying(false);
  }, [clearRaf, start]);

  const watchEnd = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.currentTime >= end) {
      video.pause();
      video.currentTime = end;
      setPlaying(false);
      clearRaf();
      return;
    }
    if (video.paused || video.ended) {
      setPlaying(false);
      clearRaf();
      return;
    }
    rafRef.current = requestAnimationFrame(watchEnd);
  }, [clearRaf, end]);

  const pauseSegment = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    setPlaying(false);
    clearRaf();
  }, [clearRaf]);

  const playSegment = useCallback(async (restart = false) => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    clearRaf();
    try {
      if (restart || video.currentTime < start || video.currentTime >= end) {
        await waitForSeek(video, start);
      }
      await video.play();
      setPlaying(true);
      rafRef.current = requestAnimationFrame(watchEnd);
      intervalRef.current = window.setInterval(watchEnd, 80);
    } catch {
      setPlaying(false);
      setError("Не удалось запустить видео. Попробуйте ещё раз.");
    }
  }, [clearRaf, end, start, watchEnd]);

  function toggleSegment() {
    if (playing) {
      pauseSegment();
      return;
    }
    void playSegment(false);
  }

  function restartSegment() {
    void playSegment(true);
  }

  useEffect(() => stop, [src, start, end, stop]);
  useEffect(() => clearRaf, [clearRaf]);

  return (
    <div className="flex h-full flex-col rounded-[22px] border border-amber-100/10 bg-[radial-gradient(ellipse_at_center,rgba(255,235,190,0.08),rgba(0,0,0,0.90)_58%)] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] md:p-3">
      <video
        ref={videoRef}
        src={src}
        preload="metadata"
        playsInline
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        className="mx-auto min-h-0 w-full flex-1 rounded-[18px] bg-black object-contain shadow-[0_24px_80px_rgba(0,0,0,0.56)]"
      />
      <div className="flex justify-center p-4">
        <div className="media-controls-panel flex flex-wrap justify-center gap-2 p-2 md:gap-3">
          <button type="button" onClick={toggleSegment} className="media-control-button media-control-button-primary">
            {playing ? <Pause size={18} /> : <Play size={18} />}
            {playing ? "Пауза" : "Играть фрагмент"}
          </button>
          <button type="button" onClick={restartSegment} className="media-control-button">
            <RotateCcw size={18} />
            Сначала
          </button>
        </div>
      </div>
      {error && <div className="pb-4 text-center text-sm text-danger">{error}</div>}
    </div>
  );
}
