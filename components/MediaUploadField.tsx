"use client";

import { ImagePlus, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CoverImageCropper } from "@/components/CoverImageCropper";

type MediaUploadFieldProps = {
  kind: "image" | "audio" | "video" | "cover";
  value?: string | null;
  onChange: (path: string) => void;
  onLocalPreviewChange?: (url: string | null) => void;
  onUploadStateChange?: (state: { loading: boolean; error: string | null }) => void;
};

export function MediaUploadField({ kind, value, onChange, onLocalPreviewChange, onUploadStateChange }: MediaUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);

  useEffect(() => () => {
    if (cropSource) URL.revokeObjectURL(cropSource);
  }, [cropSource]);
  useEffect(() => () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  function failed(message: string) {
    if (kind === "cover") setLocalPreview(null);
    setError(message);
    onUploadStateChange?.({ loading: false, error: message });
  }

  async function upload(file: File) {
    setLoading(true);
    setError(null);
    onUploadStateChange?.({ loading: true, error: null });
    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("file", file);
    try {
      const response = await fetch("/api/upload", { method: "POST", body: formData });
      const payload = (await response.json()) as { path?: string; error?: string };
      if (!response.ok || !payload.path) {
        const message = payload.error ?? "Не удалось загрузить файл";
        failed(message);
        return;
      }
      onUploadStateChange?.({ loading: false, error: null });
      if (onLocalPreviewChange) {
        const url = URL.createObjectURL(file);
        setLocalPreview(url);
        onLocalPreviewChange(url);
      }
      onChange(payload.path);
    } catch {
      const message = "Ошибка соединения. Выберите файл ещё раз.";
      failed(message);
    } finally {
      setLoading(false);
    }
  }

  function validateCover(file: File) {
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp"];
    const lowerName = file.name.toLowerCase();
    if (!allowedTypes.includes(file.type) || !allowedExtensions.some((extension) => lowerName.endsWith(extension))) {
      return "Формат изображения не поддерживается";
    }
    if (file.size > 10 * 1024 * 1024) {
      return "Файл слишком большой";
    }
    return null;
  }

  function handleFile(file: File) {
    if (loading) return;
    if (kind !== "cover") {
      void upload(file);
      return;
    }
    setError(null);
    const validationError = validateCover(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    const nextSource = URL.createObjectURL(file);
    setCropSource(nextSource);
  }

  async function applyCroppedCover(file: File, previewUrl: string) {
    setCropSource(null);
    setLocalPreview(previewUrl);
    await upload(file);
  }

  function cancelCrop() {
    setCropSource(null);
  }

  return (
    <div className="min-w-0">
      {kind === "cover" && (localPreview || value) && (
        <div className="mx-auto mb-3 max-w-xs overflow-hidden rounded-3xl border border-black/[0.06] bg-black/[0.04] shadow-soft">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={localPreview ?? value ?? ""} alt="" className="aspect-square w-full object-contain" />
        </div>
      )}
      <button
        type="button"
        className="flex w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-black/[0.12] bg-white/70 p-4 text-center transition hover:border-primary/35 hover:bg-white md:p-5"
        disabled={loading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files.item(0);
          if (file) handleFile(file);
        }}
      >
        {kind === "cover" ? <ImagePlus className="mb-2 text-primary" size={24} /> : <Upload className="mb-2 text-primary" size={24} />}
        <span className="text-sm font-semibold text-foreground">
          {loading ? "Загружаю..." : value ? (kind === "cover" ? "Изменить обложку" : "Заменить файл") : "Загрузить файл или перетащить сюда"}
        </span>
        {value && <span className="mt-1.5 max-w-full break-all text-xs leading-5 text-muted">{value}</span>}
      </button>
      {kind === "cover" && value && (
        <button
          type="button"
          className="btn btn-ghost mt-3 text-danger" disabled={loading}
          onClick={() => {
            setLocalPreview(null);
            setError(null);
            onUploadStateChange?.({ loading: false, error: null });
            onChange("");
          }}
        >
          <Trash2 size={17} />
          Удалить обложку
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={kind === "audio" ? ".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus" : kind === "video" ? ".mp4" : kind === "cover" ? ".jpg,.jpeg,.png,.webp" : ".jpg,.jpeg,.png,.webp,.gif"}
        onChange={(event) => {
          const file = event.target.files?.item(0);
          if (file) handleFile(file);
          event.currentTarget.value = "";
        }}
      />
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      {cropSource && <CoverImageCropper imageSrc={cropSource} onCancel={cancelCrop} onApply={(file, previewUrl) => void applyCroppedCover(file, previewUrl)} />}
    </div>
  );
}
