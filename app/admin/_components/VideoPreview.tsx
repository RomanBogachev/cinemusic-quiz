"use client";

import { useState } from "react";
import { SegmentPlayer } from "@/components/SegmentPlayer";

type Props = {
  src: string;
  start: number;
  end: number;
  videoMuted: boolean;
  videoUnmuteOnAnswer: boolean;
  answer: string;
};

export function VideoPreview({ answer, ...video }: Props) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="studio-preview space-y-4 text-center">
      <SegmentPlayer {...video} revealed={revealed} />
      <button type="button" className="btn" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
        {revealed ? "Скрыть ответ" : "Показать ответ"}
      </button>
      {revealed && <p className="text-xl">{answer.trim() || "Ответ пока не указан"}</p>}
    </div>
  );
}
