"use client";

import { useLayoutEffect, useRef } from "react";
import { Deco } from "./Deco";
import styles from "./DescriptionStage.module.css";

function FittedText({ value, answer = false }: { value: string; answer?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const area = box.current!;
    const node = text.current!;
    function fit() {
      const { clientWidth: width, clientHeight: height } = area;
      if (!width || !height) return;
      const ceiling = Math.min(80, width * 0.13, height * 0.65);
      // Measure real line wrapping, including explicit breaks, at quarter-pixel precision.
      function measure(columns: number) {
        node.style.columnCount = String(columns);
        let low = 1;
        let high = Math.ceil(ceiling * 4);
        while (low < high) {
          const mid = Math.ceil((low + high) / 2);
          node.style.fontSize = mid / 4 + "px";
          if (node.scrollHeight <= height && node.scrollWidth <= width) low = mid;
          else high = mid - 1;
        }
        return low / 4;
      }

      let size = measure(1);
      let columns = 1;
      // A list of many short lines can run out of height while leaving most of the width unused.
      const lines = value.split(/\r\n?|\n/).length;
      if (size < 14 && lines > 4) {
        const needed = Math.ceil(lines * 14 * 1.3 / height);
        for (const count of new Set([2, needed, needed + 1])) {
          if (count < 2 || count * 22 > width) continue;
          const candidate = measure(count);
          if (candidate > size) {
            columns = count;
            size = candidate;
          }
        }
      }
      node.style.columnCount = String(columns);
      node.style.fontSize = size + "px";
      node.style.textAlign = !answer && node.offsetHeight > size * 1.3 * 4.5 ? "left" : "center";
    }
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    document.fonts.addEventListener("loadingdone", fit);
    fit();
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [value, answer]);

  return (
    <div ref={box} className={styles.box}>
      <p ref={text} className={styles.text}>{value}</p>
    </div>
  );
}

export function DescriptionStage({ description, answer }: { description: string; answer?: string }) {
  return (
    <div className={styles.stage}>
      <div className={styles.prompt}><FittedText value={description} /></div>
      {answer !== undefined && (
        <div className={styles.solution} role="status" tabIndex={0}>
          <span>Правильный ответ</span>
          <Deco />
          <FittedText value={answer} answer />
        </div>
      )}
    </div>
  );
}
