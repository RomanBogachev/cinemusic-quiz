"use client";

import { Pause, Play, Save, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.esm.js";

type RegionLike = {
  start: number;
  end: number;
  remove: () => void;
  setOptions: (options: { start: number; end: number; color?: string }) => void;
};

type SegmentDragMode = "start" | "end" | "range";

type SegmentDragState = {
  mode: SegmentDragMode;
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

type RegionsPluginLike = ReturnType<typeof RegionsPlugin.create> & {
  addRegion: (options: {
    start: number;
    end: number;
    color: string;
    drag: boolean;
    resize: boolean;
  }) => RegionLike;
  on: (event: "region-updated", callback: (region: RegionLike) => void) => void;
};

type AudioWaveformEditorProps = {
  questionId?: string;
  src: string;
  initialStart?: number | null;
  initialEnd?: number | null;
  uploadStatus?: "idle" | "uploading" | "error" | "done";
  uploadError?: string | null;
  onRangeChange?: (range: { start: number; end: number }) => void;
  expectedUpdatedAt?: string;
  onSaved?: (updatedAt: string) => void;
};

const segmentDurations = [
  { value: 1, label: "1 сек", className: "bg-sky-500 text-white shadow-[0_10px_28px_rgba(14,165,233,0.28)] hover:bg-sky-400 focus-visible:ring-sky-300/40" },
  { value: 3, label: "3 сек", className: "bg-emerald-500 text-white shadow-[0_10px_28px_rgba(16,185,129,0.28)] hover:bg-emerald-400 focus-visible:ring-emerald-300/40" },
  { value: 5, label: "5 сек", className: "bg-orange-500 text-white shadow-[0_10px_28px_rgba(249,115,22,0.28)] hover:bg-orange-400 focus-visible:ring-orange-300/40" },
  { value: 10, label: "10 сек", className: "bg-rose-600 text-white shadow-[0_10px_28px_rgba(225,29,72,0.28)] hover:bg-rose-500 focus-visible:ring-rose-300/40" }
] as const;

const minSegmentDuration = 0.1;
const regionColor = "rgba(251, 191, 36, 0)";
const timelinePadding = 16;
const zoomLevels = [1, 2, 4, 8] as const;
const overviewPeakCount = 220;
const dragZoomPixelThreshold = 6;
const minZoomSelectionDuration = 1;

function formatTime(value: number) {
  const safeValue = Math.max(0, Math.floor(value));
  const hours = Math.floor(safeValue / 3600);
  const minutes = Math.floor((safeValue % 3600) / 60);
  const seconds = safeValue % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatRulerTime(value: number) {
  return formatTime(value);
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

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeOverviewPeaks(peaks: Array<number[]>) {
  return (peaks[0] ?? []).map((peak) => clamp(Math.abs(peak), 0.06, 1));
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;

  return Boolean(
    target.closest("input, textarea, select, button, [contenteditable='true'], [role='textbox']")
  );
}

export function AudioWaveformEditor({
  questionId,
  src,
  initialStart = 0,
  initialEnd = null,
  uploadStatus = "idle",
  uploadError = null,
  onRangeChange,
  expectedUpdatedAt,
  onSaved
}: AudioWaveformEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const overviewRef = useRef<HTMLButtonElement>(null);
  const timelineViewportRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<WaveSurfer | null>(null);
  const regionRef = useRef<RegionLike | null>(null);
  const segmentDragRef = useRef<SegmentDragState | null>(null);
  const timelineZoomDragRef = useRef<TimelineZoomDragState | null>(null);
  const segmentRafRef = useRef<number | null>(null);
  const onRangeChangeRef = useRef(onRangeChange);
  const initialStartRef = useRef(initialStart ?? 0);
  const initialEndRef = useRef(initialEnd);
  const startRef = useRef(initialStart ?? 0);
  const endRef = useRef(initialEnd ?? (initialStart ?? 0) + 1);
  const durationRef = useRef(0);
  const currentTimeRef = useRef(0);
  const hasSelectedSegmentRef = useRef(initialEnd !== null);
  const activeDurationRef = useRef<number | null>(null);
  const selectedDurationRef = useRef(1);

  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [start, setStart] = useState(initialStart ?? 0);
  const [end, setEnd] = useState((initialStart ?? 0) + 1);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timelineViewportWidth, setTimelineViewportWidth] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [viewportStart, setViewportStart] = useState(0);
  const [overviewPeaks, setOverviewPeaks] = useState<number[]>([]);
  const [timelineZoomSelection, setTimelineZoomSelection] = useState<{ start: number; end: number } | null>(null);

  const selectedDuration = useMemo(() => Math.max(0, end - start), [end, start]);
  selectedDurationRef.current = selectedDuration;
  const activeDuration = segmentDurations.find((durationOption) => Math.abs(durationOption.value - selectedDuration) < 0.05)?.value ?? null;
  activeDurationRef.current = activeDuration;
  const playheadPercent = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;
  const segmentStartPercent = duration > 0 ? clamp((start / duration) * 100, 0, 100) : 0;
  const segmentWidthPercent = duration > 0 ? clamp((selectedDuration / duration) * 100, 0, 100) : 0;
  const viewportDuration = duration > 0 ? duration / zoomLevel : 0;
  const viewportEnd = duration > 0 ? clamp(viewportStart + viewportDuration, 0, duration) : 0;
  const viewportStartPercent = duration > 0 ? clamp((viewportStart / duration) * 100, 0, 100) : 0;
  const viewportWidthPercent = duration > 0 ? clamp((viewportDuration / duration) * 100, 0, 100) : 100;
  const zoomSelectionStartPercent = timelineZoomSelection && duration > 0 ? clamp((timelineZoomSelection.start / duration) * 100, 0, 100) : 0;
  const zoomSelectionWidthPercent = timelineZoomSelection && duration > 0 ? clamp(((timelineZoomSelection.end - timelineZoomSelection.start) / duration) * 100, 0, 100) : 0;
  const rulerWidth = Math.max(0, timelineViewportWidth * zoomLevel - timelinePadding * 2);
  const rulerTicks = useMemo(() => buildRulerTicks(duration, rulerWidth), [duration, rulerWidth]);

  useEffect(() => {
    onRangeChangeRef.current = onRangeChange;
  }, [onRangeChange]);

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

  initialStartRef.current = initialStart ?? 0;
  initialEndRef.current = initialEnd;

  const syncRange = useCallback((nextStart: number, nextEnd: number, syncRegion = true) => {
    const nextRange = { start: nextStart, end: nextEnd };
    startRef.current = nextStart;
    endRef.current = nextEnd;
    setStart(nextStart);
    setEnd(nextEnd);
    onRangeChangeRef.current?.(nextRange);
    if (syncRegion) {
      regionRef.current?.setOptions({ start: nextStart, end: nextEnd, color: regionColor });
    }
  }, []);

  const seekPlayhead = useCallback((time: number, syncActiveSegment = false) => {
    const safeDuration = durationRef.current;
    const safeTime = clamp(time, 0, Math.max(0, safeDuration));
    const wave = waveRef.current;
    currentTimeRef.current = safeTime;
    setCurrentTime(safeTime);
    setError(null);
    if (syncActiveSegment) {
      const nextSegmentDuration = activeDurationRef.current ?? selectedDurationRef.current;
      if (nextSegmentDuration > 0 && safeDuration > 0) {
        const nextStart = clamp(safeTime, 0, Math.max(0, safeDuration - minSegmentDuration));
        const nextEnd = clamp(nextStart + nextSegmentDuration, nextStart + minSegmentDuration, safeDuration);
        hasSelectedSegmentRef.current = true;
        syncRange(nextStart, nextEnd);
      }
    }
    if (!wave) return;
    wave.pause();
    wave.setTime(safeTime);
  }, [syncRange]);

  const stopSegmentPlaybackMonitor = useCallback(() => {
    if (segmentRafRef.current) {
      cancelAnimationFrame(segmentRafRef.current);
      segmentRafRef.current = null;
    }
  }, []);

  const monitorSegmentPlayback = useCallback(() => {
    const wave = waveRef.current;
    if (!wave) return;

    const time = wave.getCurrentTime();
    currentTimeRef.current = time;
    setCurrentTime(time);

    if (time >= endRef.current) {
      const startTime = startRef.current;
      wave.pause();
      wave.setTime(startTime);
      currentTimeRef.current = startTime;
      setCurrentTime(startTime);
      setPlaying(false);
      stopSegmentPlaybackMonitor();
      return;
    }

    if (!wave.isPlaying()) {
      setPlaying(false);
      stopSegmentPlaybackMonitor();
      return;
    }

    segmentRafRef.current = requestAnimationFrame(monitorSegmentPlayback);
  }, [stopSegmentPlaybackMonitor]);

  const playSegment = useCallback(async (nextStart: number, nextEnd: number) => {
    const wave = waveRef.current;
    if (!wave || nextEnd <= nextStart) return;

    stopSegmentPlaybackMonitor();
    wave.pause();
    wave.setTime(nextStart);
    currentTimeRef.current = nextStart;
    setCurrentTime(nextStart);
    setError(null);

    try {
      await wave.play();
      setPlaying(true);
      segmentRafRef.current = requestAnimationFrame(monitorSegmentPlayback);
    } catch {
      setPlaying(false);
      setError("Браузер не смог запустить воспроизведение фрагмента.");
    }
  }, [monitorSegmentPlayback, stopSegmentPlaybackMonitor]);

  useEffect(() => {
    if (!containerRef.current) return;

    const regions = RegionsPlugin.create() as RegionsPluginLike;
    setReady(false);
    setError(null);
    setPlaying(false);
    setCurrentTime(0);
    setOverviewPeaks([]);
    currentTimeRef.current = 0;

    const wave = WaveSurfer.create({
      container: containerRef.current,
      url: src,
      height: 170,
      waveColor: "#10b981",
      progressColor: "#14b8a6",
      cursorColor: "#f43f5e",
      cursorWidth: 1,
      barWidth: 3,
      barGap: 2,
      barRadius: 4,
      normalize: true,
      interact: true,
      plugins: [regions]
    });

    waveRef.current = wave;

    wave.on("ready", () => {
      const fileDuration = wave.getDuration();
      const safeStart = clamp(initialStartRef.current, 0, Math.max(0, fileDuration - minSegmentDuration));
      const fallbackEnd = safeStart + 1;
      const safeEnd = clamp(initialEndRef.current ?? fallbackEnd, safeStart + minSegmentDuration, fileDuration || fallbackEnd);

      durationRef.current = fileDuration;
      setDuration(fileDuration);
      setReady(true);
      setZoomLevel(1);
      setViewportStart(0);
      setOverviewPeaks(normalizeOverviewPeaks(wave.exportPeaks({ channels: 1, maxLength: overviewPeakCount, precision: 1000 })));
      currentTimeRef.current = safeStart;
      setCurrentTime(safeStart);
      wave.setTime(safeStart);
      hasSelectedSegmentRef.current = initialEndRef.current !== null;

      regionRef.current = regions.addRegion({
        start: safeStart,
        end: safeEnd,
        color: regionColor,
        drag: true,
        resize: true
      });
      syncRange(safeStart, safeEnd, false);
    });

    wave.on("play", () => setPlaying(true));
    wave.on("pause", () => setPlaying(false));
    wave.on("finish", () => {
      if (segmentRafRef.current) {
        const startTime = startRef.current;
        stopSegmentPlaybackMonitor();
        wave.setTime(startTime);
        currentTimeRef.current = startTime;
        setCurrentTime(startTime);
      }
      setPlaying(false);
    });
    wave.on("timeupdate", (time) => {
      currentTimeRef.current = time;
      setCurrentTime(time);
    });
    wave.on("interaction", (time) => {
      const nextTime = typeof time === "number" ? time : wave.getCurrentTime();
      currentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      const nextSegmentDuration = activeDurationRef.current ?? selectedDurationRef.current;
      if (nextSegmentDuration > 0 && durationRef.current > 0) {
        const nextStart = clamp(nextTime, 0, Math.max(0, durationRef.current - minSegmentDuration));
        const nextEnd = clamp(nextStart + nextSegmentDuration, nextStart + minSegmentDuration, durationRef.current);
        hasSelectedSegmentRef.current = true;
        syncRange(nextStart, nextEnd);
      }
      setError(null);
    });
    regions.on("region-updated", (region) => {
      const nextStart = clamp(region.start, 0, Math.max(0, durationRef.current - minSegmentDuration));
      const nextEnd = clamp(region.end, nextStart + minSegmentDuration, durationRef.current || region.end);
      hasSelectedSegmentRef.current = true;
      syncRange(nextStart, nextEnd, false);
      setError(null);
    });

    return () => {
      stopSegmentPlaybackMonitor();
      wave.destroy();
      waveRef.current = null;
      regionRef.current = null;
      durationRef.current = 0;
    };
  }, [src, syncRange, stopSegmentPlaybackMonitor]);

  async function playPause() {
    const wave = waveRef.current;
    if (!wave) return;
    setError(null);
    stopSegmentPlaybackMonitor();

    if (wave.isPlaying()) {
      wave.pause();
      setPlaying(false);
      return;
    }

    wave.setTime(currentTimeRef.current);
    try {
      await wave.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
      setError("Браузер не смог запустить воспроизведение.");
    }
  }

  function handleEditorKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.code !== "Space" && event.key !== " ") return;
    if (event.repeat || !ready || isEditableTarget(event.target)) return;

    event.preventDefault();
    void playPause();
  }

  function handleEditorPointerDownCapture(event: React.PointerEvent<HTMLDivElement>) {
    if (isEditableTarget(event.target)) return;
    rootRef.current?.focus({ preventScroll: true });
  }

  function stop() {
    const wave = waveRef.current;
    if (!wave) return;
    stopSegmentPlaybackMonitor();
    wave.pause();
    const nextTime = startRef.current || 0;
    wave.setTime(nextTime);
    currentTimeRef.current = nextTime;
    setCurrentTime(nextTime);
  }

  async function chooseSegment(segmentDuration: number) {
    if (!ready || durationRef.current <= 0) return;
    const fileDuration = durationRef.current;
    const nextStart = clamp(startRef.current, 0, Math.max(0, fileDuration - minSegmentDuration));
    const nextEnd = clamp(nextStart + segmentDuration, nextStart + minSegmentDuration, fileDuration);

    if (nextEnd <= nextStart) {
      setError("От текущей позиции до конца файла не хватает аудио");
      return;
    }

    setError(null);
    hasSelectedSegmentRef.current = true;
    syncRange(nextStart, nextEnd);
    await playSegment(nextStart, nextEnd);
  }

  function centerViewportAt(time: number, nextZoomLevel = zoomLevel) {
    const fileDuration = durationRef.current;
    if (fileDuration <= 0) return;
    const nextViewportDuration = fileDuration / nextZoomLevel;
    const maxViewportStart = Math.max(0, fileDuration - nextViewportDuration);
    setViewportStart(clamp(time - nextViewportDuration / 2, 0, maxViewportStart));
  }

  function changeZoom(direction: "in" | "out") {
    const nextZoomLevel = direction === "in"
      ? zoomLevels.find((level) => level > zoomLevel + 0.01) ?? zoomLevels[zoomLevels.length - 1]
      : [...zoomLevels].reverse().find((level) => level < zoomLevel - 0.01) ?? zoomLevels[0];
    if (!nextZoomLevel || nextZoomLevel === zoomLevel) return;

    const viewportCenter = viewportStart + viewportDuration / 2;
    const preferredCenter = currentTimeRef.current > 0 ? currentTimeRef.current : viewportCenter;
    setZoomLevel(nextZoomLevel);
    centerViewportAt(preferredCenter, nextZoomLevel);
  }

  function fitTimeline() {
    setZoomLevel(1);
    setViewportStart(0);
  }

  function centerViewportFromOverview(clientX: number) {
    const overview = overviewRef.current;
    if (!overview || durationRef.current <= 0) return;
    const rect = overview.getBoundingClientRect();
    const x = clamp(clientX - rect.left, 0, Math.max(1, rect.width));
    centerViewportAt((x / Math.max(1, rect.width)) * durationRef.current);
  }

  function secondsFromTimelinePointer(clientX: number) {
    const timeline = timelineRef.current;
    if (!timeline || durationRef.current <= 0) return 0;
    const rect = timeline.getBoundingClientRect();
    const trackLeft = rect.left + timelinePadding;
    const trackWidth = Math.max(1, rect.width - timelinePadding * 2);
    const x = clamp(clientX - trackLeft, 0, trackWidth);
    return (x / trackWidth) * durationRef.current;
  }

  function zoomToTimelineSelection(selectionStart: number, selectionEnd: number) {
    const fileDuration = durationRef.current;
    if (fileDuration <= 0) return;
    const nextStart = clamp(Math.min(selectionStart, selectionEnd), 0, fileDuration);
    const nextEnd = clamp(Math.max(selectionStart, selectionEnd), 0, fileDuration);
    const selectedDuration = nextEnd - nextStart;
    if (selectedDuration < minZoomSelectionDuration) return;

    const maxZoom = zoomLevels[zoomLevels.length - 1];
    const nextZoomLevel = clamp(fileDuration / selectedDuration, zoomLevels[0], maxZoom);
    const nextViewportDuration = fileDuration / nextZoomLevel;
    const preferredStart = nextZoomLevel >= maxZoom
      ? nextStart + selectedDuration / 2 - nextViewportDuration / 2
      : nextStart;
    setZoomLevel(nextZoomLevel);
    setViewportStart(clamp(preferredStart, 0, Math.max(0, fileDuration - nextViewportDuration)));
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

  function nudgePlayhead(delta: number) {
    const wave = waveRef.current;
    if (!ready || durationRef.current <= 0) return;
    stopSegmentPlaybackMonitor();
    wave?.pause();
    setPlaying(false);
    seekPlayhead(currentTimeRef.current + delta, true);
  }

  function handlePlayheadPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    seekFromPointer(event.clientX);
  }

  function handlePlayheadPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    seekFromPointer(event.clientX);
  }

  function seekFromPointer(clientX: number) {
    seekPlayhead(secondsFromTimelinePointer(clientX), true);
  }

  function secondsFromPointer(clientX: number) {
    return secondsFromTimelinePointer(clientX);
  }

  function updateSegment(nextStart: number, nextEnd: number, previewTime: number) {
    const fileDuration = durationRef.current;
    if (fileDuration <= 0) return;
    const safeStart = clamp(nextStart, 0, Math.max(0, fileDuration - minSegmentDuration));
    const safeEnd = clamp(nextEnd, safeStart + minSegmentDuration, fileDuration);
    syncRange(safeStart, safeEnd);
    seekPlayhead(previewTime);
  }

  function handleSegmentPointerDown(mode: SegmentDragMode, event: React.PointerEvent<HTMLElement>) {
    if (!ready || durationRef.current <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    stopSegmentPlaybackMonitor();
    waveRef.current?.pause();
    setPlaying(false);
    hasSelectedSegmentRef.current = true;
    segmentDragRef.current = {
      mode,
      pointerStart: secondsFromPointer(event.clientX),
      rangeStart: startRef.current,
      rangeEnd: endRef.current
    };

    if (mode === "start") seekPlayhead(startRef.current);
    if (mode === "end") seekPlayhead(endRef.current);
    if (mode === "range") seekPlayhead(startRef.current);
  }

  function handleSegmentPointerMove(event: React.PointerEvent<HTMLElement>) {
    const drag = segmentDragRef.current;
    if (!drag || durationRef.current <= 0) return;
    event.preventDefault();
    event.stopPropagation();

    const pointerTime = secondsFromPointer(event.clientX);
    if (drag.mode === "start") {
      const nextStart = clamp(pointerTime, 0, drag.rangeEnd - minSegmentDuration);
      updateSegment(nextStart, drag.rangeEnd, nextStart);
      return;
    }

    if (drag.mode === "end") {
      const nextEnd = clamp(pointerTime, drag.rangeStart + minSegmentDuration, durationRef.current);
      updateSegment(drag.rangeStart, nextEnd, nextEnd);
      return;
    }

    const segmentLength = drag.rangeEnd - drag.rangeStart;
    const delta = pointerTime - drag.pointerStart;
    const nextStart = clamp(drag.rangeStart + delta, 0, Math.max(0, durationRef.current - segmentLength));
    updateSegment(nextStart, nextStart + segmentLength, nextStart);
  }

  function handleSegmentPointerUp(event: React.PointerEvent<HTMLElement>) {
    if (segmentDragRef.current) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Pointer capture can already be released by the browser.
      }
    }
    segmentDragRef.current = null;
  }

  function handleTimelinePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!ready || durationRef.current <= 0) return;
    if (event.target instanceof HTMLElement && event.target.closest("[data-playhead-handle], [data-segment-handle]")) return;

    event.preventDefault();
    event.stopPropagation();
    const pointerTime = secondsFromTimelinePointer(event.clientX);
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
    if (!drag || drag.pointerId !== event.pointerId || durationRef.current <= 0) return;

    const pointerTime = secondsFromTimelinePointer(event.clientX);
    const moved = drag.moved || Math.abs(event.clientX - drag.pointerStartX) >= dragZoomPixelThreshold;
    timelineZoomDragRef.current = { ...drag, currentTime: pointerTime, moved };

    if (moved) {
      event.preventDefault();
      event.stopPropagation();
      const nextStart = Math.min(drag.startTime, pointerTime);
      const nextEnd = Math.max(drag.startTime, pointerTime);
      setTimelineZoomSelection({ start: nextStart, end: nextEnd });
    }
  }

  function handleTimelinePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const drag = timelineZoomDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture can already be released by the browser.
    }

    timelineZoomDragRef.current = null;
    setTimelineZoomSelection(null);

    if (drag.moved) {
      event.preventDefault();
      event.stopPropagation();
      zoomToTimelineSelection(drag.startTime, drag.currentTime);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    seekPlayhead(drag.startTime, true);
  }

  function handleTimelinePointerCancel(event: React.PointerEvent<HTMLDivElement>) {
    if (timelineZoomDragRef.current?.pointerId === event.pointerId) {
      timelineZoomDragRef.current = null;
      setTimelineZoomSelection(null);
    }
  }

  async function saveSegments() {
    if (!questionId) {
      setError("Сначала сохраните вопрос, затем можно создать постоянные аудионарезки.");
      return;
    }
    if (endRef.current <= startRef.current) {
      setError("Выберите фрагмент на timeline");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/audio/segments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ questionId, expectedUpdatedAt, startTime: startRef.current, endTime: endRef.current })
      });
      const payload = (await response.json()) as { error?: string; question: { updatedAt: string } };
      if (!response.ok) {
        setError(payload.error ?? "Не удалось сохранить нарезки");
        return;
      }
      onSaved?.(payload.question.updatedAt);
    } catch {
      setError("Не удалось сохранить нарезки. Проверьте соединение.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      onKeyDown={handleEditorKeyDown}
      onPointerDownCapture={handleEditorPointerDownCapture}
      className="max-w-full overflow-hidden rounded-[28px] border border-emerald-300/30 bg-[radial-gradient(circle_at_top_left,rgba(16,185,129,0.18),transparent_36%),radial-gradient(circle_at_bottom_right,rgba(20,184,166,0.12),transparent_32%),#020617] p-4 shadow-[0_24px_78px_rgba(15,23,42,0.32),inset_0_1px_0_rgba(255,255,255,0.08)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300/30 md:p-5"
    >
      <div className="mb-4 flex flex-col justify-between gap-3 rounded-[22px] border border-white/[0.12] bg-slate-900/[0.72] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] md:flex-row md:items-end">
        <div>
          <div className="mb-2 inline-flex rounded-full border border-emerald-200/70 bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-emerald-950 shadow-[0_8px_20px_rgba(16,185,129,0.16)]">
            Точный таймлайн
          </div>
          <h3 className="text-2xl font-extrabold tracking-[-0.04em] text-white">Редактор аудиофрагмента</h3>
          <p className="mt-1 max-w-3xl text-sm font-medium leading-6 text-slate-200">
            Поставьте playhead на нужный момент и выберите длительность фрагмента. Пробел — Play/Pause.
          </p>
        </div>
        <div className="rounded-full border border-cyan-200/40 bg-cyan-50 px-3 py-1.5 text-xs font-extrabold tabular-nums text-cyan-950 shadow-[0_10px_26px_rgba(103,232,249,0.16)]">
          {formatTime(currentTime)} / {duration ? formatTime(duration) : "..."}
        </div>
      </div>

      <div className="relative max-w-full overflow-hidden rounded-[24px] border border-emerald-300/20 bg-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        {!ready && (
          <div className="pointer-events-none absolute inset-x-4 top-1/2 z-20 -translate-y-1/2 rounded-2xl border border-emerald-300/20 bg-slate-950/90 px-4 py-3 text-center text-sm font-semibold text-slate-200 shadow-lg backdrop-blur">
            Загружаем waveform...
          </div>
        )}

        <div className="border-b border-white/[0.08] bg-slate-950/58 px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-300">
              Overview
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-bold tabular-nums text-slate-200">
                {formatTime(viewportStart)} — {formatTime(viewportEnd)}
              </span>
              <div className="inline-flex items-center overflow-hidden rounded-full border border-white/15 bg-slate-950/70 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <button
                  type="button"
                  className="rounded-full px-3 py-1.5 text-xs font-extrabold text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/50 disabled:cursor-not-allowed disabled:text-slate-500"
                  onClick={() => changeZoom("out")}
                  disabled={!ready || zoomLevel <= zoomLevels[0] + 0.01}
                >
                  −
                </button>
                <span className="min-w-12 px-2 text-center text-[11px] font-extrabold tabular-nums text-cyan-100">
                  {formatZoomLevel(zoomLevel)}
                </span>
                <button
                  type="button"
                  className="rounded-full px-3 py-1.5 text-xs font-extrabold text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/50 disabled:cursor-not-allowed disabled:text-slate-500"
                  onClick={() => changeZoom("in")}
                  disabled={!ready || zoomLevel >= zoomLevels[zoomLevels.length - 1] - 0.01}
                >
                  +
                </button>
                <button
                  type="button"
                  className="rounded-full px-3 py-1.5 text-xs font-extrabold text-cyan-950 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/50 disabled:cursor-not-allowed disabled:bg-transparent disabled:text-slate-500 enabled:bg-cyan-50"
                  onClick={fitTimeline}
                  disabled={!ready || zoomLevel <= 1.01}
                >
                  Весь трек
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            ref={overviewRef}
            aria-label="Область просмотра таймлайна"
            className="relative block h-12 w-full cursor-pointer overflow-hidden rounded-2xl border border-cyan-200/15 bg-[linear-gradient(90deg,rgba(16,185,129,0.18),rgba(20,184,166,0.14),rgba(14,165,233,0.16)),linear-gradient(180deg,rgba(255,255,255,0.08),transparent)] text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/25"
            onPointerDown={handleOverviewPointerDown}
            onPointerMove={handleOverviewPointerMove}
          >
            <div className="pointer-events-none absolute inset-x-3 inset-y-2 flex items-center gap-px">
              {overviewPeaks.length > 0 ? (
                overviewPeaks.map((peak, index) => (
                  <span
                    key={`${index}-${peak.toFixed(3)}`}
                    className="min-w-px flex-1 rounded-full bg-gradient-to-t from-emerald-500/55 via-teal-300/75 to-emerald-100/90 shadow-[0_0_8px_rgba(45,212,191,0.12)]"
                    style={{ height: `${Math.max(10, peak * 100)}%` }}
                  />
                ))
              ) : (
                <span className="h-px flex-1 bg-white/18" />
              )}
            </div>
            <div className="pointer-events-none absolute inset-y-2 rounded-md border-l border-r border-cyan-100/70 bg-cyan-200/[0.12] shadow-[0_0_18px_rgba(103,232,249,0.18)]"
              style={{
                left: `calc(0.75rem + (100% - 1.5rem) * ${segmentStartPercent / 100})`,
                width: `calc((100% - 1.5rem) * ${segmentWidthPercent / 100})`
              }}
            />
            <div className="pointer-events-none absolute inset-y-1 rounded-xl border border-white/75 bg-white/[0.10] shadow-[0_0_0_1px_rgba(103,232,249,0.18),0_12px_28px_rgba(15,23,42,0.24)] transition-[left,width]"
              style={{
                left: `calc(0.75rem + (100% - 1.5rem) * ${viewportStartPercent / 100})`,
                width: `calc((100% - 1.5rem) * ${viewportWidthPercent / 100})`
              }}
            />
            <div
              className="pointer-events-none absolute inset-y-1 w-px rounded-full bg-rose-300 shadow-[0_0_12px_rgba(251,113,133,0.72)]"
              style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${playheadPercent / 100})` }}
            />
          </button>
        </div>

        <div ref={timelineViewportRef} className="overflow-hidden">
          <div
            ref={timelineRef}
            className="relative min-w-full cursor-crosshair px-4 pb-9 pt-12"
            style={{
              width: `${zoomLevel * 100}%`,
              transform: `translate3d(-${viewportStartPercent}%, 0, 0)`,
              transition: "transform 180ms ease, width 180ms ease"
            }}
            onPointerDownCapture={handleTimelinePointerDown}
            onPointerMove={handleTimelinePointerMove}
            onPointerUp={handleTimelinePointerUp}
            onPointerCancel={handleTimelinePointerCancel}
          >
            <div className="pointer-events-none absolute inset-x-4 top-3 h-8 rounded-t-xl border-t border-emerald-300/15 bg-gradient-to-b from-emerald-300/[0.035] to-transparent">
              {rulerTicks.map((tick) => (
                <div
                  key={`${tick.time}-${tick.major ? "major" : "minor"}`}
                  className="absolute bottom-0 top-0"
                  style={{ left: `${duration > 0 ? (tick.time / duration) * 100 : 0}%` }}
                >
                  <span
                    className={
                      tick.major
                        ? "absolute bottom-0 block h-5 border-l border-emerald-100/65"
                        : "absolute bottom-0 block h-2.5 border-l border-emerald-100/28"
                    }
                  />
                  {tick.label && (
                    <span className="absolute left-1 top-0 whitespace-nowrap text-[10px] font-semibold tabular-nums text-emerald-100/70">
                      {formatRulerTime(tick.time)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div ref={containerRef} className="relative z-10 overflow-hidden rounded-2xl border border-emerald-300/15 bg-gradient-to-b from-emerald-950/75 to-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]" />
            <div
              data-segment-handle
              className="absolute bottom-8 top-12 z-20 cursor-grab rounded-xl bg-transparent active:cursor-grabbing"
              style={{
                left: `calc(1rem + (100% - 2rem) * ${segmentStartPercent / 100})`,
                width: `calc((100% - 2rem) * ${segmentWidthPercent / 100})`,
                minWidth: "26px"
              }}
              onPointerDown={(event) => handleSegmentPointerDown("range", event)}
              onPointerMove={handleSegmentPointerMove}
              onPointerUp={handleSegmentPointerUp}
              onPointerCancel={handleSegmentPointerUp}
              aria-label="Переместить фрагмент"
            />
            <button
              type="button"
              data-segment-handle
              aria-label="Изменить начало фрагмента"
              className="group absolute bottom-7 top-11 z-30 w-5 -translate-x-1/2 cursor-ew-resize bg-transparent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200/35"
              style={{ left: `calc(1rem + (100% - 2rem) * ${segmentStartPercent / 100})` }}
              onPointerDown={(event) => handleSegmentPointerDown("start", event)}
              onPointerMove={handleSegmentPointerMove}
              onPointerUp={handleSegmentPointerUp}
              onPointerCancel={handleSegmentPointerUp}
            />
            <button
              type="button"
              data-segment-handle
              aria-label="Изменить конец фрагмента"
              className="group absolute bottom-7 top-11 z-30 w-5 -translate-x-1/2 cursor-ew-resize bg-transparent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200/35"
              style={{ left: `calc(1rem + (100% - 2rem) * ${(segmentStartPercent + segmentWidthPercent) / 100})` }}
              onPointerDown={(event) => handleSegmentPointerDown("end", event)}
              onPointerMove={handleSegmentPointerMove}
              onPointerUp={handleSegmentPointerUp}
              onPointerCancel={handleSegmentPointerUp}
            />
            {segmentWidthPercent > 0 && (
              <div
                className="pointer-events-none absolute bottom-8 top-12 z-30 rounded-sm border-l border-r border-cyan-100/80 bg-cyan-300/[0.14] shadow-[inset_0_0_0_1px_rgba(103,232,249,0.08),0_0_18px_rgba(103,232,249,0.16)] mix-blend-screen"
                style={{
                  left: `calc(1rem + (100% - 2rem) * ${segmentStartPercent / 100})`,
                  width: `calc((100% - 2rem) * ${segmentWidthPercent / 100})`
                }}
                aria-hidden="true"
              >
                <span className="absolute left-0 top-0 h-full w-px bg-cyan-50" />
                <span className="absolute right-0 top-0 h-full w-px bg-cyan-50" />
              </div>
            )}
            {timelineZoomSelection && zoomSelectionWidthPercent > 0 && (
              <div
                className="pointer-events-none absolute bottom-8 top-12 z-[35] rounded-sm border-l border-r border-sky-100/85 bg-sky-300/[0.18] shadow-[inset_0_0_0_1px_rgba(186,230,253,0.16),0_0_22px_rgba(56,189,248,0.18)]"
                style={{
                  left: `calc(1rem + (100% - 2rem) * ${zoomSelectionStartPercent / 100})`,
                  width: `calc((100% - 2rem) * ${zoomSelectionWidthPercent / 100})`
                }}
                aria-hidden="true"
              />
            )}
            <div
              className="pointer-events-none absolute bottom-5 top-12 z-40 w-px rounded-full bg-rose-400 shadow-[0_0_14px_rgba(244,63,94,0.72)]"
              style={{ left: `calc(1rem + (100% - 2rem) * ${playheadPercent / 100})` }}
            />
            <button
              type="button"
              data-playhead-handle
              aria-label="Переместить playhead"
              className="absolute bottom-4 z-50 h-4 w-4 -translate-x-1/2 rounded-full border border-white bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.72)] transition hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-300/35"
              style={{ left: `calc(1rem + (100% - 2rem) * ${playheadPercent / 100})` }}
              onPointerDown={handlePlayheadPointerDown}
              onPointerMove={handlePlayheadPointerMove}
            />
          </div>
        </div>
      </div>

      {uploadStatus === "uploading" && <p className="mt-3 rounded-2xl border border-cyan-200/[0.55] bg-cyan-50 px-3 py-2 text-sm font-semibold text-cyan-950">Загрузка аудио в фоне...</p>}
      {uploadStatus === "error" && <p className="mt-3 rounded-2xl border border-rose-200/70 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-950">{uploadError ?? "Не удалось загрузить аудио"}</p>}
      {error && <p className="mt-3 rounded-2xl border border-rose-200/70 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-950">{error}</p>}

      <div className="mt-4 grid gap-3">
        <div className="flex flex-wrap items-center gap-2 rounded-[22px] border border-white/[0.12] bg-slate-900/70 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <span className="px-2 text-xs font-extrabold uppercase tracking-[0.18em] text-slate-200">Трек</span>
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-emerald-200 bg-emerald-100 px-4 py-2 text-sm font-extrabold text-emerald-950 shadow-[0_10px_28px_rgba(16,185,129,0.18)] transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200/[0.55] active:translate-y-0 disabled:cursor-not-allowed disabled:border-slate-500/40 disabled:bg-slate-800 disabled:text-slate-300"
            onClick={() => void playPause()}
            disabled={!ready}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
            Play / Pause
          </button>
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-extrabold text-slate-950 shadow-[0_10px_28px_rgba(255,255,255,0.12)] transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-100/45 active:translate-y-0 disabled:cursor-not-allowed disabled:border-slate-500/40 disabled:bg-slate-800 disabled:text-slate-300"
            onClick={stop}
            disabled={!ready}
          >
            <Square size={18} />
            Stop
          </button>
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-sm font-extrabold text-cyan-950 shadow-[0_10px_24px_rgba(103,232,249,0.16)] transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/50 active:translate-y-0 disabled:cursor-not-allowed disabled:border-slate-500/40 disabled:bg-slate-800 disabled:text-slate-300"
            onClick={() => nudgePlayhead(-0.5)}
            disabled={!ready}
            aria-label="Сдвинуть playhead на 0.5 секунды назад"
          >
            -0.5 сек
          </button>
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-sm font-extrabold text-cyan-950 shadow-[0_10px_24px_rgba(103,232,249,0.16)] transition hover:-translate-y-0.5 hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/50 active:translate-y-0 disabled:cursor-not-allowed disabled:border-slate-500/40 disabled:bg-slate-800 disabled:text-slate-300"
            onClick={() => nudgePlayhead(0.5)}
            disabled={!ready}
            aria-label="Сдвинуть playhead на 0.5 секунды вперёд"
          >
            +0.5 сек
          </button>
          <div className="ml-auto w-full rounded-xl border border-cyan-200/70 bg-cyan-50 px-3 py-2 text-xs font-extrabold tabular-nums text-cyan-950 shadow-[0_10px_24px_rgba(103,232,249,0.12)] sm:w-auto">
            Текущий момент: {formatTime(currentTime)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-[22px] border border-white/[0.12] bg-slate-900/70 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <span className="px-2 text-xs font-extrabold uppercase tracking-[0.18em] text-slate-200">Фрагмент</span>
          {segmentDurations.map((durationOption) => (
            <button
              key={durationOption.value}
              type="button"
              className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-4 ${
                durationOption.className
              } ${activeDuration === durationOption.value ? "scale-[1.03] ring-2 ring-white/75" : "opacity-88 hover:opacity-100"}`}
              onClick={() => void chooseSegment(durationOption.value)}
              disabled={!ready}
            >
              {durationOption.label}
            </button>
          ))}
          <div className="ml-auto grid w-full min-w-[240px] grid-cols-3 overflow-hidden rounded-xl border border-amber-200/70 bg-amber-50 text-xs font-extrabold tabular-nums text-amber-950 shadow-[0_10px_24px_rgba(251,191,36,0.14)] sm:w-auto">
            <span className="border-r border-amber-200 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-[0.14em] text-amber-700">Начало</span>
              {formatTime(start)}
            </span>
            <span className="border-r border-amber-200 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-[0.14em] text-amber-700">Конец</span>
              {formatTime(end)}
            </span>
            <span className="px-3 py-2">
              <span className="block text-[10px] uppercase tracking-[0.14em] text-amber-700">Длина</span>
              {formatTime(selectedDuration)}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {questionId ? (
            <button
              type="button"
              className="btn btn-primary disabled:cursor-not-allowed disabled:border-slate-600 disabled:bg-slate-800 disabled:text-slate-200 disabled:shadow-none"
              onClick={() => void saveSegments()}
              disabled={saving}
            >
              <Save size={18} />
              {saving ? "Сохраняю..." : "Применить настройки"}
            </button>
          ) : (
            <p className="max-w-md rounded-2xl border border-white/[0.10] bg-white/[0.04] px-3 py-2 text-right text-xs font-semibold leading-5 text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              Нарезки будут доступны после сохранения вопроса.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
