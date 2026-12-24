"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { StudioDialog } from "@/components/StudioDialog";
import { getCroppedImage } from "@/lib/getCroppedImage";

type CoverImageCropperProps = {
  imageSrc: string;
  aspect?: number;
  outputWidth?: number;
  outputHeight?: number;
  onCancel: () => void;
  onApply: (file: File, previewUrl: string) => void;
};

export function CoverImageCropper({ imageSrc, aspect = 16 / 9, outputWidth = 1280, outputHeight = 720, onCancel, onApply }: CoverImageCropperProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedAreaPixels(null);
    setError(null);
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
  }, [imageSrc]);

  useEffect(() => {
    if (!croppedAreaPixels) return;
    let active = true;
    let nextPreviewUrl: string | null = null;
    const timer = window.setTimeout(() => {
      void getCroppedImage(imageSrc, croppedAreaPixels, outputWidth, outputHeight)
        .then((blob) => {
          if (!active) return;
          nextPreviewUrl = URL.createObjectURL(blob);
          setPreviewUrl((current) => {
            if (current) URL.revokeObjectURL(current);
            return nextPreviewUrl;
          });
        })
        .catch(() => {
          if (active) setError("Не удалось обновить предпросмотр");
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (nextPreviewUrl) URL.revokeObjectURL(nextPreviewUrl);
    };
  }, [croppedAreaPixels, imageSrc, outputHeight, outputWidth]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function applyCrop() {
    if (!croppedAreaPixels) {
      setError("Выберите изображение");
      return;
    }
    setProcessing(true);
    setError(null);
    try {
      const blob = await getCroppedImage(imageSrc, croppedAreaPixels, outputWidth, outputHeight);
      const file = new File([blob], `cover-${Date.now()}.jpg`, { type: "image/jpeg" });
      const finalPreviewUrl = URL.createObjectURL(blob);
      onApply(file, finalPreviewUrl);
    } catch {
      setError("Не удалось обработать изображение");
    } finally {
      setProcessing(false);
    }
  }

  function reset() {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setError(null);
  }

  return (
    <StudioDialog
      wide
      busy={processing}
      title="Настроить обложку"
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn btn-ghost" disabled={processing} onClick={onCancel}>
            Отмена
          </button>
          <button type="button" className="btn btn-ghost" aria-label="Сбросить" disabled={processing} onClick={reset}>
            <RotateCcw size={18} />
            <span className="hidden sm:inline">Сбросить</span>
          </button>
          <button type="button" className="btn btn-primary" disabled={processing || !croppedAreaPixels} onClick={() => void applyCrop()}>
            {processing ? "Обработка…" : "Применить"}
          </button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_26%]">
        <div className="min-w-0">
          <div className="cover-cropper relative h-[clamp(180px,40dvh,60vw)] overflow-hidden rounded-xl bg-black md:h-[clamp(220px,calc(92dvh-256px),min(49vw,760px))]">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              minZoom={1}
              maxZoom={3}
              objectFit="cover"
              showGrid
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setCroppedAreaPixels(pixels)}
              mediaProps={{ onError: () => setError("Не удалось открыть изображение") }}
            />
          </div>
          <div className="mt-4 flex items-center gap-3">
            <label className="sr-only text-sm font-semibold sm:not-sr-only" htmlFor="cover-zoom">
              Масштаб
            </label>
            <button type="button" className="btn btn-ghost" aria-label="Уменьшить масштаб" disabled={zoom <= 1} onClick={() => setZoom((value) => Math.max(1, value - 0.1))}>
              <Minus size={18} />
            </button>
            <input
              id="cover-zoom"
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              aria-valuetext={Math.round(zoom * 100) + "%"}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="h-6 min-w-0 flex-1 accent-[var(--studio-gold)]"
            />
            <button type="button" className="btn btn-ghost" aria-label="Увеличить масштаб" disabled={zoom >= 3} onClick={() => setZoom((value) => Math.min(3, value + 0.1))}>
              <Plus size={18} />
            </button>
            <output htmlFor="cover-zoom" className="w-12 text-right text-sm tabular-nums">{Math.round(zoom * 100)}%</output>
          </div>
        </div>

        <aside className="min-w-0 text-sm">
          <h3 className="font-semibold">Предпросмотр обложки</h3>
          <div className="mt-3 overflow-hidden rounded-xl border border-[var(--studio-line)] bg-black/30" style={{ aspectRatio: aspect }}>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Обложка после кадрирования" className="h-full w-full object-contain" />
            ) : null}
          </div>
          <p className="mt-3 text-[var(--studio-gold)]">JPEG · {outputWidth} × {outputHeight} px</p>
          <p className="mt-2 leading-5 text-[var(--studio-muted)]">Перетащите изображение и настройте масштаб. На карточке останется область внутри рамки.</p>
          {error && <p role="alert" className="mt-3 text-rose-300">{error}</p>}
        </aside>
      </div>
    </StudioDialog>
  );
}
