"use client";

import { useState } from "react";
import { DescriptionStage } from "./DescriptionStage";

export function DescriptionPreview({ description, answer }: { description: string; answer: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-3 text-center">
      <div className="h-[55dvh]">
        <DescriptionStage description={description} answer={shown ? answer || "Ответ пока не указан" : undefined} />
      </div>
      <button type="button" className="btn" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {shown ? "Скрыть ответ" : "Показать ответ"}
      </button>
    </div>
  );
}
