"use client";
import { useEffect, useRef, useState } from "react";

// One editing form is mounted at a time, including on the legacy routes.
export function useEditGuard() {
  const dirty = useRef(false);
  const [changed, setChanged] = useState(false);
  function mark(value = true) {
    dirty.current = value;
    setChanged(value);
  }
  useEffect(() => {
    function beforeUnload(e: BeforeUnloadEvent) {
      if (!dirty.current) return;
      e.preventDefault();
      e.returnValue = true;
    }
    function confirmExit() {
      if (!dirty.current) return true;
      if (!confirm("Есть несохранённые изменения. Отменить правки и перейти дальше?")) return false;
      mark(false);
      return true;
    }
    function link(e: MouseEvent) {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (
        !a ||
        a.target === "_blank" ||
        a.hasAttribute("download") ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.button !== 0
      )
        return;
      if (!confirmExit()) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    let restoring = false;
    function back(e: PopStateEvent) {
      if (restoring) {
        restoring = false;
        return;
      }
      if (!confirmExit()) {
        e.stopImmediatePropagation();
        restoring = true;
        history.forward();
      }
    }
    document.addEventListener("click", link, true);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("popstate", back, true);
    return () => {
      document.removeEventListener("click", link, true);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("popstate", back, true);
    };
  }, []);
  return { changed, mark };
}
