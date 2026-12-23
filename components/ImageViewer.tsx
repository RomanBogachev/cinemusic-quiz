"use client";
import { useRef, useState } from "react";
import { ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
export function ImageViewer({ src, title }: { src: string; title?: string | null }) {
  const [status, setStatus] = useState("Загрузка…");
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ x: number; y: number }>();
  const box = useRef<HTMLDivElement>(null);
  function resize(scale: number) {
    const el = box.current!;
    const ratio = scale / zoom;
    const x = (el.scrollLeft + el.clientWidth / 2) * ratio - el.clientWidth / 2;
    const y = (el.scrollTop + el.clientHeight / 2) * ratio - el.clientHeight / 2;
    setZoom(scale);
    el.firstElementChild?.setAttribute("style", "width:" + scale * 100 + "%;height:" + scale * 100 + "%");
    el.scrollTo(x, y);
  }
  return (
    <>
      <div
        className="photo"
        ref={box}
        onPointerDown={(e) => {
          if (zoom === 1 || e.pointerType !== "mouse") return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX + e.currentTarget.scrollLeft, y: e.clientY + e.currentTarget.scrollTop };
        }}
        onPointerMove={(e) => {
          if (drag.current && e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY);
        }}
        onLostPointerCapture={() => (drag.current = undefined)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          draggable={false}
          src={src}
          alt={title || "Вопрос"}
          onLoad={() => setStatus("")}
          onError={() => setStatus("Не удалось загрузить фото")}
        />
      </div>
      {status ? (
        <span role="status">{status}</span>
      ) : (
        <div className="zoom tools">
          <button aria-label="Уменьшить" disabled={zoom === 1} onClick={() => resize(zoom - 1)}>
            <ZoomOut />
          </button>
          <button aria-label="Сбросить масштаб" onClick={() => resize(1)}>
            <RotateCcw />
            {zoom}×
          </button>
          <button aria-label="Увеличить" disabled={zoom === 5} onClick={() => resize(zoom + 1)}>
            <ZoomIn />
          </button>
        </div>
      )}
    </>
  );
}
