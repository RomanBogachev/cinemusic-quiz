"use client";
import { useEffect, useRef, type ReactNode } from "react";
export function CardGrid({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function move(e: KeyboardEvent) {
      const grid = ref.current;
      if (!grid || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      const cards = Array.from(grid.querySelectorAll("a"));
      const index = cards.findIndex((a) => a === e.target);
      if (index < 0 && e.target !== document.body) return;
      const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
      const delta = new Map([
        ["ArrowLeft", -1],
        ["ArrowRight", 1],
        ["ArrowDown", columns],
        ["ArrowUp", -columns],
      ]).get(e.key);
      if (!delta) return;
      const next = cards[index < 0 ? 0 : index + delta];
      if (next) {
        e.preventDefault();
        next.focus();
      }
    }
    window.addEventListener("keydown", move);
    return () => window.removeEventListener("keydown", move);
  }, []);
  return (
    <div ref={ref} className="card-grid">
      {children}
    </div>
  );
}
