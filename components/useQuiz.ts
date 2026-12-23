import { useEffect, useState } from "react";
import type { PlayerQuestion } from "./QuestionPlayer";

export function read(key: string) {
  try {
    return localStorage.getItem("quiz:" + key);
  } catch {
    return null;
  }
}
export function save(key: string, value: string) {
  try {
    localStorage.setItem("quiz:" + key, value);
  } catch {
    /* Storage disabled */
  }
}

export function useQuizResources(active: boolean, next?: PlayerQuestion) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    async function acquire() {
      if (document.hidden || (lock && !lock.released)) return;
      try {
        const candidate = await navigator.wakeLock.request("screen");
        if (disposed || document.hidden || (lock && !lock.released)) await candidate.release();
        else lock = candidate;
      } catch {
        /* Optional on unsupported devices */
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
  useEffect(() => {
    if (!next || next.mediaType==="text") return;
    if (next.mediaType === "image") {
      const img = new Image();
      img.src = next.mediaFilePath;
      return () => img.removeAttribute("src");
    }
    const media = document.createElement(next.mediaType);
    media.preload = "metadata";
    media.src = next.audioOnePath || next.mediaFilePath;
    return () => {
      media.removeAttribute("src");
      media.load();
    };
  }, [next]);
}

export function useVolume() {
  const [level, setLevel] = useState(1);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const saved = Number(read("volume") ?? 1);
    if (saved >= 0 && saved <= 1) setLevel(saved);
    setMuted(read("mute") === "true");
  }, []);
  return {
    level,
    muted,
    change(value: number) {
      setLevel(value);
      save("volume", String(value));
      setMuted(false);
      save("mute", "false");
    },
    toggle() {
      setMuted(!muted);
      save("mute", String(!muted));
    },
  };
}
