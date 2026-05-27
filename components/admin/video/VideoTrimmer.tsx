"use client";

import { Pause, Play, Square } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clamp } from "@/lib/time";

type VideoRange = {
  start: number;
  end: number;
};

type DragMode = "start" | "end" | "range" | "playhead";

type VideoTrimmerProps = {
  src: string;
  initialStart?: number | null;
  initialEnd?: number | null;
  defaultSelectionDuration?: number;
  minSelectionDuration?: number;
  onChange: (range: VideoRange) => void;
  onDurationChange?: (duration: number) => void;
  onReadyChange?: (ready: boolean) => void;
};

type DragState = {
  mode: DragMode;
  pointerStart: number;
  rangeStart: number;
  rangeEnd: number;
};

type TimelineZoomDragState = {
  pointerId: number;
  pointerStartX: number;
  startTime: number;
  currentTime: number;
  moved: boolean;
};

type VideoThumbnail = {
  time: number;
  url: string;
};

const DEFAULT_THUMBNAIL_COUNT = 12;
const MIN_THUMBNAIL_COUNT = 8;
const MAX_THUMBNAIL_COUNT = 18;
const timelinePadding = 16;
const zoomLevels = [1, 2, 4, 8] as const;
const dragZoomPixelThreshold = 6;
const minZoomSelectionDuration = 1;

function secondsToPercent(seconds: number, duration: number) {
  if (!duration) return 0;
  return clamp((seconds / duration) * 100, 0, 100);
}

function secondsToViewportPercent(seconds: number, viewportStart: number, viewportDuration: number) {
  if (!viewportDuration) return 0;
  return clamp(((seconds - viewportStart) / viewportDuration) * 100, 0, 100);
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00:00";
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatRulerTime(seconds: number) {
  return formatTime(seconds);
}

function formatZoomLevel(value: number) {
  return Number.isInteger(value) ? `${value}x` : `${value.toFixed(1)}x`;
}

function getRulerTickStep(duration: number, width: number) {
  const pixelsPerSecond = width > 0 && duration > 0 ? width / duration : 0;
  if (pixelsPerSecond >= 16) return 0.5;
  if (pixelsPerSecond >= 8) return 1;
  if (pixelsPerSecond >= 4) return 2;
  if (pixelsPerSecond >= 2) return 5;
  return 10;
}

function getRulerLabelStep(duration: number, width: number) {
  const pixelsPerSecond = width > 0 && duration > 0 ? width / duration : 0;
  if (pixelsPerSecond >= 70 && duration <= 180) return 1;
  if (pixelsPerSecond >= 34 && duration <= 300) return 2;
  if (pixelsPerSecond >= 14 && duration <= 900) return 5;
  if (duration <= 1800) return 10;
  return 30;
}

function buildRulerTicks(duration: number, width: number) {
  if (!duration) return [];

  const tickStep = getRulerTickStep(duration, width);
  const labelStep = getRulerLabelStep(duration, width);
  const tickCount = Math.floor(duration / tickStep);
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => {
    const time = Number((index * tickStep).toFixed(3));
    const isWholeSecond = Math.abs(time - Math.round(time)) < 0.001;
    return {
      time,
      major: isWholeSecond,
      label: isWholeSecond && Math.round(time) % labelStep === 0
    };
  }).filter((tick) => tick.time <= duration);

  const lastTick = ticks[ticks.length - 1];
  if (!lastTick || duration - lastTick.time > tickStep * 0.45) {
    ticks.push({ time: duration, major: true, label: true });
  }

  return ticks;
}

function waitForEvent(element: HTMLVideoElement, eventName: "loadedmetadata" | "seeked", signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Video loading cancelled", "AbortError"));
      return;
    }

    const cleanup = () => {
      element.removeEventListener(eventName, onSuccess);
      element.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onSuccess = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Video event failed"));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Video loading cancelled", "AbortError"));
    };
    element.addEventListener(eventName, onSuccess, { once: true });
    element.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function waitForThumbnailSeek(video: HTMLVideoElement, seconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Thumbnail generation cancelled", "AbortError"));
      return;
    }

    const target = Math.max(0, seconds);
    if (Math.abs(video.currentTime - target) < 0.015 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Could not seek video thumbnail"));
    };
    const onSeeked = () => {
      requestAnimationFrame(done);
    };
    const onError = () => fail();
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("Thumbnail generation cancelled", "AbortError"));
    };
    const timeout = window.setTimeout(fail, 2000);

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    video.currentTime = target;
  });
}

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

function drawVideoCover(context: CanvasRenderingContext2D, video: HTMLVideoElement, width: number, height: number) {
  const videoWidth = video.videoWidth || width;
  const videoHeight = video.videoHeight || height;
  const scale = Math.max(width / videoWidth, height / videoHeight);
  const drawWidth = videoWidth * scale;
  const drawHeight = videoHeight * scale;
  const offsetX = (width - drawWidth) / 2;
  const offsetY = (height - drawHeight) / 2;

  context.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
}

function getThumbnailCount(duration: number) {
  if (duration < 12) return MIN_THUMBNAIL_COUNT;
  if (duration > 180) return MAX_THUMBNAIL_COUNT;
  return DEFAULT_THUMBNAIL_COUNT;
}

function getThumbnailTime(index: number, count: number, duration: number) {
  const safeEnd = Math.max(0, duration - 0.05);
  if (count <= 1) return Math.min(0.1, safeEnd);
  const first = Math.min(0.1, safeEnd);
  const last = Math.max(first, safeEnd);
  return first + ((last - first) * index) / (count - 1);
}

async function generateThumbnails(src: string, duration: number, signal?: AbortSignal) {
  const video = document.createElement("video");
  try {
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.preload = "auto";
    video.playsInline = true;
    video.src = src;
    video.load();

    if (video.readyState < 1) await waitForEvent(video, "loadedmetadata", signal);

    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 90;
    const context = canvas.getContext("2d");
    if (!context) return [];

    const count = getThumbnailCount(duration);
    const frames: VideoThumbnail[] = [];
    for (let index = 0; index < count; index += 1) {
      if (signal?.aborted) throw new DOMException("Thumbnail generation cancelled", "AbortError");
      const time = getThumbnailTime(index, count, duration);
      await waitForThumbnailSeek(video, time, signal);
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawVideoCover(context, video, canvas.width, canvas.height);
      frames.push({ time, url: canvas.toDataURL("image/jpeg", 0.78) });
    }
    return frames;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}

export function VideoTrimmer({
  src,
  initialStart = 0,
  initialEnd,
  defaultSelectionDuration = 10,
  minSelectionDuration = 0.5,
  onChange,
  onDurationChange,
  onReadyChange
}: VideoTrimmerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overviewRef = useRef<HTMLButtonElement>(null);
  const timelineViewportRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const timelineZoomDragRef = useRef<TimelineZoomDragState | null>(null);
  const previewSelectionRef = useRef(false);
  const rangeRef = useRef<VideoRange>({ start: initialStart ?? 0, end: initialEnd ?? defaultSelectionDuration });

  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(initialStart ?? 0);
  const [end, setEnd] = useState(initialEnd ?? defaultSelectionDuration);
  const [currentTime, setCurrentTime] = useState(initialStart ?? 0);
  const [timelineViewportWidth, setTimelineViewportWidth] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [viewportStart, setViewportStart] = useState(0);
  const [timelineZoomSelection, setTimelineZoomSelection] = useState<{ start: number; end: number } | null>(null);
  const [thumbnails, setThumbnails] = useState<VideoThumbnail[]>([]);
  const [thumbnailsLoading, setThumbnailsLoading] = useState(false);
  const [metadataLoading, setMetadataLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectionDuration = Math.max(0, end - start);
  const leftPercent = secondsToPercent(start, duration);
  const widthPercent = secondsToPercent(selectionDuration, duration);
  const rightPercent = secondsToPercent(end, duration);
  const playheadPercent = secondsToPercent(currentTime, duration);
  const viewportDuration = duration > 0 ? duration / zoomLevel : 0;
  const viewportEnd = duration > 0 ? clamp(viewportStart + viewportDuration, 0, duration) : 0;
  const viewportStartPercent = duration > 0 ? secondsToPercent(viewportStart, duration) : 0;
  const viewportWidthPercent = duration > 0 ? secondsToPercent(viewportDuration, duration) : 100;
  const viewportSelectionStart = clamp(start, viewportStart, viewportEnd);
  const viewportSelectionEnd = clamp(end, viewportStart, viewportEnd);
  const viewportSelectionVisible = end > viewportStart && start < viewportEnd && viewportSelectionEnd > viewportSelectionStart;
  const viewportLeftPercent = secondsToViewportPercent(viewportSelectionStart, viewportStart, viewportDuration);
  const viewportWidthSelectionPercent = secondsToViewportPercent(viewportSelectionEnd, viewportStart, viewportDuration) - viewportLeftPercent;
  const viewportPlayheadVisible = currentTime >= viewportStart && currentTime <= viewportEnd;
  const viewportPlayheadPercent = secondsToViewportPercent(currentTime, viewportStart, viewportDuration);
  const zoomSelectionStartPercent = timelineZoomSelection && duration > 0 ? secondsToViewportPercent(timelineZoomSelection.start, viewportStart, viewportDuration) : 0;
  const zoomSelectionWidthPercent = timelineZoomSelection && duration > 0 ? secondsToViewportPercent(timelineZoomSelection.end, viewportStart, viewportDuration) - zoomSelectionStartPercent : 0;
  const rulerWidth = Math.max(0, timelineViewportWidth - timelinePadding * 2);
  const rulerTicks = useMemo(() => buildRulerTicks(viewportDuration, rulerWidth), [viewportDuration, rulerWidth]);
  const visibleThumbnailTiles = useMemo(() => {
    const tileCount = clamp(Math.ceil((timelineViewportWidth || 720) / 96), 6, 18);
    const fallbackCount = Math.max(DEFAULT_THUMBNAIL_COUNT, Math.round(tileCount));
    return Array.from({ length: Math.round(tileCount) }, (_, index) => {
      const tileStart = viewportStart + (viewportDuration * index) / tileCount;
      const tileEnd = viewportStart + (viewportDuration * (index + 1)) / tileCount;
      const midpoint = (tileStart + tileEnd) / 2;
      const thumbnail = thumbnails.reduce<VideoThumbnail | null>((nearest, candidate) => {
        if (!nearest) return candidate;
        return Math.abs(candidate.time - midpoint) < Math.abs(nearest.time - midpoint) ? candidate : nearest;
      }, null);
      return { index, thumbnail, opacity: 0.45 + (index % 4) * 0.12 };
    }).slice(0, fallbackCount);
  }, [thumbnails, timelineViewportWidth, viewportDuration, viewportStart]);

  const stopRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    const element = timelineViewportRef.current;
    if (!element) return;

    const updateWidth = () => {
      setTimelineViewportWidth(element.clientWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (duration <= 0) {
      setViewportStart(0);
      return;
    }

    const maxViewportStart = Math.max(0, duration - viewportDuration);
    setViewportStart((previous) => clamp(previous, 0, maxViewportStart));
  }, [duration, viewportDuration]);

  const emitRange = useCallback((nextStart: number, nextEnd: number) => {
    const roundedStart = Number(nextStart.toFixed(3));
    const roundedEnd = Number(nextEnd.toFixed(3));
    rangeRef.current = { start: roundedStart, end: roundedEnd };
    setStart(roundedStart);
    setEnd(roundedEnd);
    onChange({ start: roundedStart, end: roundedEnd });
  }, [onChange]);

  const normalizeRange = useCallback((nextStart: number, nextEnd: number) => {
    if (!duration) return null;
    let normalizedStart = clamp(nextStart, 0, Math.max(0, duration - minSelectionDuration));
    let normalizedEnd = clamp(nextEnd, normalizedStart + minSelectionDuration, duration);

    if (normalizedEnd - normalizedStart < minSelectionDuration) {
      normalizedEnd = clamp(normalizedStart + minSelectionDuration, minSelectionDuration, duration);
      normalizedStart = clamp(normalizedEnd - minSelectionDuration, 0, Math.max(0, duration - minSelectionDuration));
    }

    return { start: normalizedStart, end: normalizedEnd };
  }, [duration, minSelectionDuration]);

  const setRange = useCallback((nextStart: number, nextEnd: number) => {
    const normalized = normalizeRange(nextStart, nextEnd);
    if (!normalized) return;
    setError(null);
    emitRange(normalized.start, normalized.end);
    return normalized;
  }, [emitRange, normalizeRange]);

  const secondsFromClientX = useCallback((clientX: number) => {
    const rect = timelineRef.current?.getBoundingClientRect();
    if (!rect || !duration) return 0;
    const trackLeft = rect.left + timelinePadding;
    const trackWidth = Math.max(1, rect.width - timelinePadding * 2);
    const relativeX = clamp(clientX - trackLeft, 0, trackWidth);
    return clamp(viewportStart + (relativeX / trackWidth) * viewportDuration, 0, duration);
  }, [duration, viewportDuration, viewportStart]);

  const pause = useCallback(() => {
    const video = videoRef.current;
    if (video) video.pause();
    previewSelectionRef.current = false;
    setIsPlaying(false);
    stopRaf();
  }, [stopRaf]);

  const seekPreview = useCallback((seconds: number) => {
    const video = videoRef.current;
    const nextTime = clamp(seconds, 0, Math.max(0, (duration || 0) - 0.05));
    if (video) {
      video.pause();
      video.currentTime = nextTime;
    }
    previewSelectionRef.current = false;
    setIsPlaying(false);
    setCurrentTime(nextTime);
    stopRaf();
  }, [duration, stopRaf]);

  const tick = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextTime = video.currentTime;
    setCurrentTime(nextTime);

    if (video.paused || video.ended) {
      previewSelectionRef.current = false;
      setIsPlaying(false);
      stopRaf();
      return;
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [stopRaf]);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !duration) return;
    if (isPlaying) {
      pause();
      return;
    }

    const playhead = currentTime;
    await waitForSeek(video, playhead);
    video.currentTime = playhead;
    setCurrentTime(playhead);
    previewSelectionRef.current = false;
    try {
      await video.play();
      setIsPlaying(true);
      rafRef.current = requestAnimationFrame(tick);
      intervalRef.current = window.setInterval(tick, 80);
    } catch {
      previewSelectionRef.current = false;
      setIsPlaying(false);
      setError("Браузер не смог запустить воспроизведение.");
    }
  }, [currentTime, duration, isPlaying, pause, tick]);

  const stop = useCallback(() => {
    const video = videoRef.current;
    rangeRef.current = { start, end };
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
    setCurrentTime(0);
    previewSelectionRef.current = false;
    setIsPlaying(false);
    stopRaf();
  }, [end, start, stopRaf]);

  const startDrag = useCallback((mode: DragMode, event: React.PointerEvent<HTMLElement>) => {
    if (!duration) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pause();
    dragRef.current = {
      mode,
      pointerStart: secondsFromClientX(event.clientX),
      rangeStart: rangeRef.current.start,
      rangeEnd: rangeRef.current.end
    };

    if (mode === "playhead") {
      seekPreview(secondsFromClientX(event.clientX));
      return;
    }

    if (mode === "start") {
      seekPreview(rangeRef.current.start);
      return;
    }

    if (mode === "end") {
      seekPreview(rangeRef.current.end);
      return;
    }

    seekPreview(rangeRef.current.start);
  }, [duration, pause, secondsFromClientX, seekPreview]);

  const updateDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || !duration) return;
    event.preventDefault();
    const pointerSeconds = secondsFromClientX(event.clientX);

    if (drag.mode === "playhead") {
      seekPreview(pointerSeconds);
      return;
    }

    if (drag.mode === "start") {
      const nextRange = setRange(pointerSeconds, drag.rangeEnd);
      if (nextRange) seekPreview(nextRange.start);
      return;
    }

    if (drag.mode === "end") {
      const nextRange = setRange(drag.rangeStart, pointerSeconds);
      if (nextRange) seekPreview(nextRange.end);
      return;
    }

    const selectionLength = drag.rangeEnd - drag.rangeStart;
    const delta = pointerSeconds - drag.pointerStart;
    const nextStart = clamp(drag.rangeStart + delta, 0, duration - selectionLength);
    const nextRange = setRange(nextStart, nextStart + selectionLength);
    if (nextRange) seekPreview(nextRange.start);
  }, [duration, secondsFromClientX, seekPreview, setRange]);

  const finishDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Pointer capture may already be released by the browser.
      }
    }
    dragRef.current = null;
  }, []);

  function handleTimelinePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!duration) return;
    if (event.target instanceof HTMLElement && event.target.closest("[data-video-timeline-handle]")) return;

    event.preventDefault();
    event.stopPropagation();
    const pointerTime = secondsFromClientX(event.clientX);
    timelineZoomDragRef.current = {
      pointerId: event.pointerId,
      pointerStartX: event.clientX,
      startTime: pointerTime,
      currentTime: pointerTime,
      moved: false
    };
    setTimelineZoomSelection(null);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleTimelinePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = timelineZoomDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !duration) return;

    const pointerTime = secondsFromClientX(event.clientX);
    const moved = drag.moved || Math.abs(event.clientX - drag.pointerStartX) >= dragZoomPixelThreshold;
    timelineZoomDragRef.current = { ...drag, currentTime: pointerTime, moved };

    if (moved) {
      event.preventDefault();
      event.stopPropagation();
      setTimelineZoomSelection({
        start: Math.min(drag.startTime, pointerTime),
        end: Math.max(drag.startTime, pointerTime)
      });
    }
  }

  function handleTimelinePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const drag = timelineZoomDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }

    timelineZoomDragRef.current = null;
    setTimelineZoomSelection(null);

    event.preventDefault();
    event.stopPropagation();
    if (drag.moved) {
      zoomToTimelineSelection(drag.startTime, drag.currentTime);
      return;
    }

    seekPreview(drag.startTime);
  }

  function handleTimelinePointerCancel(event: React.PointerEvent<HTMLDivElement>) {
    if (timelineZoomDragRef.current?.pointerId === event.pointerId) {
      timelineZoomDragRef.current = null;
      setTimelineZoomSelection(null);
    }
  }

  function centerViewportAt(time: number, nextZoomLevel = zoomLevel) {
    if (duration <= 0) return;
    const nextViewportDuration = duration / nextZoomLevel;
    const maxViewportStart = Math.max(0, duration - nextViewportDuration);
    setViewportStart(clamp(time - nextViewportDuration / 2, 0, maxViewportStart));
  }

  function changeZoom(direction: "in" | "out") {
    const nextZoomLevel = direction === "in"
      ? zoomLevels.find((level) => level > zoomLevel + 0.01) ?? zoomLevels[zoomLevels.length - 1]
      : [...zoomLevels].reverse().find((level) => level < zoomLevel - 0.01) ?? zoomLevels[0];
    if (!nextZoomLevel || nextZoomLevel === zoomLevel) return;

    const viewportCenter = viewportStart + viewportDuration / 2;
    const preferredCenter = currentTime > 0 ? currentTime : viewportCenter;
    setZoomLevel(nextZoomLevel);
    centerViewportAt(preferredCenter, nextZoomLevel);
  }

  function fitTimeline() {
    setZoomLevel(1);
    setViewportStart(0);
  }

  function centerViewportFromOverview(clientX: number) {
    const overview = overviewRef.current;
    if (!overview || duration <= 0) return;
    const rect = overview.getBoundingClientRect();
    const x = clamp(clientX - rect.left, 0, Math.max(1, rect.width));
    centerViewportAt((x / Math.max(1, rect.width)) * duration);
  }

  function handleOverviewPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    centerViewportFromOverview(event.clientX);
  }

  function handleOverviewPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    centerViewportFromOverview(event.clientX);
  }

  function zoomToTimelineSelection(selectionStart: number, selectionEnd: number) {
    if (duration <= 0) return;
    const nextStart = clamp(Math.min(selectionStart, selectionEnd), 0, duration);
    const nextEnd = clamp(Math.max(selectionStart, selectionEnd), 0, duration);
    const selectedDuration = nextEnd - nextStart;
    if (selectedDuration < minZoomSelectionDuration) return;

    const maxZoom = zoomLevels[zoomLevels.length - 1];
    const nextZoomLevel = clamp(duration / selectedDuration, zoomLevels[0], maxZoom);
    const nextViewportDuration = duration / nextZoomLevel;
    const preferredStart = nextZoomLevel >= maxZoom
      ? nextStart + selectedDuration / 2 - nextViewportDuration / 2
      : nextStart;
    setZoomLevel(nextZoomLevel);
    setViewportStart(clamp(preferredStart, 0, Math.max(0, duration - nextViewportDuration)));
  }

  useLayoutEffect(() => {
    setMetadataLoading(true);
    setThumbnails([]);
    setError(null);
    setDuration(0);
    setCurrentTime(0);
    setZoomLevel(1);
    setViewportStart(0);
    setTimelineZoomSelection(null);
    setIsPlaying(false);
    previewSelectionRef.current = false;
    onReadyChange?.(false);
    stopRaf();
    videoRef.current?.load();
  }, [onReadyChange, src, stopRaf]);

  useEffect(() => {
    return () => stopRaf();
  }, [stopRaf]);

  useEffect(() => {
    if (!duration) return;
    const controller = new AbortController();
    let cancelled = false;
    setThumbnailsLoading(true);
    generateThumbnails(src, duration, controller.signal)
      .then((frames) => {
        if (!cancelled) setThumbnails(frames);
      })
      .catch((thumbnailError: unknown) => {
        if (thumbnailError instanceof DOMException && thumbnailError.name === "AbortError") return;
        if (!cancelled) setThumbnails([]);
      })
      .finally(() => {
        if (!cancelled) setThumbnailsLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [duration, src]);

  return (
    <section className="w-full overflow-hidden rounded-[28px] border border-white/10 bg-[#0b0b0f] p-4 text-white shadow-floating md:p-5">
      <div className="overflow-hidden rounded-[24px] border border-white/10 bg-black shadow-soft">
        <video
          key={src}
          ref={videoRef}
          src={src}
          preload="metadata"
          playsInline
          className="mx-auto max-h-[55vh] min-h-[240px] w-full bg-black object-contain"
          onLoadedMetadata={(event) => {
            const nextDuration = event.currentTarget.duration;
            if (!Number.isFinite(nextDuration) || nextDuration <= 0) {
              setMetadataLoading(false);
              onReadyChange?.(false);
              setError("Не удалось прочитать длительность видео.");
              return;
            }

            const normalizedDuration = Number(nextDuration.toFixed(3));
            const savedStart = initialStart ?? 0;
            const fallbackEnd = Math.min(normalizedDuration, defaultSelectionDuration);
            const savedEnd = initialEnd && initialEnd > savedStart ? initialEnd : fallbackEnd;
            const nextStart = clamp(savedStart, 0, Math.max(0, normalizedDuration - minSelectionDuration));
            const nextEnd = clamp(savedEnd, nextStart + minSelectionDuration, normalizedDuration);

            setDuration(normalizedDuration);
            setMetadataLoading(false);
            onReadyChange?.(true);
            onDurationChange?.(normalizedDuration);
            emitRange(nextStart, nextEnd);
            event.currentTarget.currentTime = nextStart;
            setCurrentTime(nextStart);

            if (savedEnd > normalizedDuration) {
              setError("Сохранённый конец фрагмента был за пределами видео, диапазон скорректирован.");
            }
          }}
          onError={() => {
            setMetadataLoading(false);
            onReadyChange?.(false);
            setError("Видео не удалось загрузить. Проверьте mp4-файл.");
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={stop}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="media-control-button" disabled={!duration} onClick={() => void togglePlay()}>
          {isPlaying ? <Pause size={18} /> : <Play size={18} />}
          {isPlaying ? "Пауза" : "Play / Pause"}
        </button>
        <button type="button" className="media-control-button" disabled={!duration} onClick={stop}>
          <Square size={18} />
          Stop
        </button>
      </div>

      <div className="mt-4 overflow-hidden rounded-[24px] border border-emerald-300/20 bg-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div className="flex flex-col justify-between gap-2 border-b border-white/[0.08] bg-slate-950/58 px-4 py-3 text-sm text-white/70 md:flex-row md:items-center">
          <span>{metadataLoading ? "Загружаем metadata..." : `Текущий кадр: ${formatTime(currentTime)} из ${formatTime(duration)}`}</span>
          <span>
            {thumbnailsLoading
              ? "Готовим кадры таймлайна..."
              : `Фрагмент: ${formatTime(start)} - ${formatTime(end)} · ${formatTime(selectionDuration)}`}
          </span>
        </div>

        <div className="border-b border-white/[0.08] bg-slate-950/58 px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-300">Overview</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-bold tabular-nums text-slate-200">
                {formatTime(viewportStart)} — {formatTime(viewportEnd)}
              </span>
              <div className="inline-flex items-center overflow-hidden rounded-full border border-white/15 bg-slate-950/70 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <button
                  type="button"
                  className="rounded-full px-3 py-1.5 text-xs font-extrabold text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/50 disabled:cursor-not-allowed disabled:text-slate-500"
                  aria-label="Уменьшить масштаб timeline"
                  onClick={() => changeZoom("out")}
                  disabled={!duration || zoomLevel <= zoomLevels[0] + 0.01}
                >
                  −
                </button>
                <span className="min-w-12 px-2 text-center text-[11px] font-extrabold tabular-nums text-cyan-100">
                  {formatZoomLevel(zoomLevel)}
                </span>
                <button
                  type="button"
                  className="rounded-full px-3 py-1.5 text-xs font-extrabold text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/50 disabled:cursor-not-allowed disabled:text-slate-500"
                  aria-label="Увеличить масштаб timeline"
                  onClick={() => changeZoom("in")}
                  disabled={!duration || zoomLevel >= zoomLevels[zoomLevels.length - 1] - 0.01}
                >
                  +
                </button>
                <button
                  type="button"
                  className="rounded-full px-3 py-1.5 text-xs font-extrabold text-cyan-950 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/50 disabled:cursor-not-allowed disabled:bg-transparent disabled:text-slate-500 enabled:bg-cyan-50"
                  onClick={fitTimeline}
                  disabled={!duration || zoomLevel <= 1.01}
                >
                  Весь ролик
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            ref={overviewRef}
            aria-label="Область просмотра видеотаймлайна"
            className="relative block h-14 w-full cursor-pointer overflow-hidden rounded-2xl border border-cyan-200/15 bg-slate-950 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/25"
            onPointerDown={handleOverviewPointerDown}
            onPointerMove={handleOverviewPointerMove}
          >
            <div className="pointer-events-none absolute inset-1.5 grid overflow-hidden rounded-xl" style={{ gridTemplateColumns: `repeat(${Math.max(thumbnails.length, DEFAULT_THUMBNAIL_COUNT)}, minmax(0, 1fr))` }}>
              {thumbnails.length > 0 ? thumbnails.map((thumbnail, index) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={`overview-${thumbnail.time}-${index}`} src={thumbnail.url} alt="" className="h-full w-full object-cover opacity-60 saturate-[0.78]" />
              )) : Array.from({ length: DEFAULT_THUMBNAIL_COUNT }).map((_, index) => (
                <span key={index} className="h-full border-r border-white/5 bg-[linear-gradient(135deg,rgba(16,185,129,0.24),rgba(20,184,166,0.08))]" style={{ opacity: 0.4 + (index % 4) * 0.12 }} />
              ))}
            </div>
            <div className="pointer-events-none absolute inset-y-2 rounded-md border-l border-r border-cyan-100/70 bg-cyan-200/[0.12] shadow-[0_0_18px_rgba(103,232,249,0.18)]"
              style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${leftPercent / 100})`, width: `calc((100% - 1.5rem) * ${widthPercent / 100})` }}
            />
            <div className="pointer-events-none absolute inset-y-1 rounded-xl border border-white/75 bg-white/[0.10] shadow-[0_0_0_1px_rgba(103,232,249,0.18),0_12px_28px_rgba(15,23,42,0.24)] transition-[left,width]"
              style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${viewportStartPercent / 100})`, width: `calc((100% - 1.5rem) * ${viewportWidthPercent / 100})` }}
            />
            <div className="pointer-events-none absolute inset-y-1 w-px rounded-full bg-rose-300 shadow-[0_0_12px_rgba(251,113,133,0.72)]" style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${playheadPercent / 100})` }} />
          </button>
        </div>

        <div ref={timelineViewportRef} className="overflow-hidden bg-[#111217]">
          <div
            ref={timelineRef}
            className="relative h-[118px] min-w-full touch-none md:h-[128px]"
            onPointerDownCapture={handleTimelinePointerDown}
            onPointerMove={handleTimelinePointerMove}
            onPointerUp={handleTimelinePointerUp}
            onPointerCancel={handleTimelinePointerCancel}
          >
            <div className="absolute inset-x-0 top-0 z-10 h-8 border-b border-white/10 bg-black/45">
              {rulerTicks.map((tick) => (
                <div
                  key={`${tick.time}-${tick.major ? "major" : "minor"}`}
                  className="absolute bottom-0 top-0"
                  style={{ left: `${secondsToPercent(tick.time, viewportDuration)}%` }}
                >
                  <span
                    className={
                      tick.major
                        ? "absolute bottom-0 block h-4 border-l border-white/55"
                        : "absolute bottom-0 block h-2 border-l border-white/22"
                    }
                  />
                  {tick.label && (
                    <span className="absolute left-1 top-0.5 whitespace-nowrap text-[10px] font-semibold tabular-nums text-white/70">
                      {formatRulerTime(viewportStart + tick.time)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="absolute inset-x-0 bottom-3 top-8 grid border-y border-white/10" style={{ gridTemplateColumns: `repeat(${visibleThumbnailTiles.length}, minmax(72px, 1fr))` }}>
              {visibleThumbnailTiles.map((tile) => (
                tile.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={`${tile.thumbnail.time}-${tile.index}`} src={tile.thumbnail.url} alt="" className="h-full w-full object-cover opacity-80" />
                ) : (
                  <div
                    key={tile.index}
                    className="h-full border-r border-white/5 bg-[linear-gradient(135deg,rgba(255,255,255,0.14),rgba(255,255,255,0.03))]"
                    style={{ opacity: tile.opacity }}
                  />
                )
              ))}
            </div>

            {viewportSelectionVisible && (
              <>
                <div className="absolute bottom-3 left-0 top-8 z-10 bg-black/62" style={{ width: `${viewportLeftPercent}%` }} />
                <div className="absolute bottom-3 top-8 z-10 bg-black/62" style={{ left: `${viewportLeftPercent + viewportWidthSelectionPercent}%`, right: 0 }} />
                <div
                  data-video-timeline-handle
                  className="absolute bottom-3 top-8 z-20 cursor-grab rounded-sm border-l border-r border-cyan-100/80 bg-cyan-300/[0.14] shadow-[inset_0_0_0_1px_rgba(103,232,249,0.08),0_0_18px_rgba(103,232,249,0.16)] active:cursor-grabbing"
                  style={{ left: `${viewportLeftPercent}%`, width: `${viewportWidthSelectionPercent}%` }}
                  onPointerDown={(event) => startDrag("range", event)}
                  onPointerMove={updateDrag}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  aria-label="Выбранный диапазон"
                />
              </>
            )}
            {start >= viewportStart && start <= viewportEnd && (
              <button
                type="button"
                data-video-timeline-handle
                className="group absolute bottom-3 top-8 z-30 w-10 -translate-x-1/2 cursor-ew-resize bg-transparent outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/35"
                style={{ left: `${secondsToViewportPercent(start, viewportStart, viewportDuration)}%` }}
                onPointerDown={(event) => startDrag("start", event)}
                onPointerMove={updateDrag}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                aria-label="Начало фрагмента"
              >
                <span className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-md border border-cyan-100 bg-cyan-300 shadow-[0_0_16px_rgba(103,232,249,0.72)] transition group-hover:w-2" />
                <span className="absolute left-1/2 top-1/2 h-7 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/35" />
              </button>
            )}
            {end >= viewportStart && end <= viewportEnd && (
              <button
                type="button"
                data-video-timeline-handle
                className="group absolute bottom-3 top-8 z-30 w-10 -translate-x-1/2 cursor-ew-resize bg-transparent outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/35"
                style={{ left: `${secondsToViewportPercent(end, viewportStart, viewportDuration)}%` }}
                onPointerDown={(event) => startDrag("end", event)}
                onPointerMove={updateDrag}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                aria-label="Конец фрагмента"
              >
                <span className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-md border border-cyan-100 bg-cyan-300 shadow-[0_0_16px_rgba(103,232,249,0.72)] transition group-hover:w-2" />
                <span className="absolute left-1/2 top-1/2 h-7 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/35" />
              </button>
            )}
            {timelineZoomSelection && zoomSelectionWidthPercent > 0 && (
              <div
                className="pointer-events-none absolute bottom-3 top-8 z-[35] rounded-sm border-l border-r border-sky-100/85 bg-sky-300/[0.18] shadow-[inset_0_0_0_1px_rgba(186,230,253,0.16),0_0_22px_rgba(56,189,248,0.18)]"
                style={{ left: `${zoomSelectionStartPercent}%`, width: `${zoomSelectionWidthPercent}%` }}
                aria-hidden="true"
              />
            )}
            {viewportPlayheadVisible && (
              <>
                <div className="absolute inset-y-0 z-40 w-px bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]" style={{ left: `${viewportPlayheadPercent}%` }} />
                <button
                  type="button"
                  data-video-timeline-handle
                  className="absolute bottom-1 z-50 h-5 w-5 -translate-x-1/2 cursor-grab rounded-full border-2 border-white bg-rose-500 shadow-[0_0_16px_rgba(251,113,133,0.85)] transition hover:scale-110 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-300/35"
                  style={{ left: `${viewportPlayheadPercent}%` }}
                  onPointerDown={(event) => startDrag("playhead", event)}
                  onPointerMove={updateDrag}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  aria-label="Переместить playhead"
                />
              </>
            )}
          </div>
        </div>

        <p className="mt-3 text-sm text-white/58">Перетащите края, выделенную область или playhead. В квизе будет проигрываться только выбранный диапазон.</p>
      </div>

      {error && <p className="mt-3 rounded-2xl border border-danger/25 bg-danger/15 p-3 text-sm text-white">{error}</p>}
    </section>
  );
}
