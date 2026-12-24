"use client";
import { useEffect, useRef, useState } from "react";
import { editTraversal } from "./EditHistoryGuard";

export function confirmDiscard() {
  return confirm("Есть несохранённые изменения. Отменить правки и перейти дальше?");
}

function historyIndex() {
  return (window as Window & { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index;
}

// One editing form is mounted at a time, including on the legacy routes.
export function useEditGuard() {
  const dirty = useRef(false);
  const initial = useRef<{ index?: number; url: string; state: unknown }>();
  const [changed, setChanged] = useState(false);
  function mark(value = true) {
    if (value && !dirty.current) initial.current = { index: historyIndex(), url: location.href, state: history.state };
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
      if (document.querySelector('form[aria-busy="true"]')) return false;
      if (!dirty.current) return true;
      if (!confirmDiscard()) return false;
      mark(false);
      return true;
    }
    function link(e: MouseEvent) {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (
        !a ||
        a.target === "_blank" ||
        a.getAttribute("href")?.startsWith("#") ||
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
    function back(e: Event) {
      if (restoring) {
        // The router must not remount the form on the return traversal.
        e.preventDefault();
        restoring = false;
        return;
      }
      if (!confirmExit()) {
        e.preventDefault();
        const source = initial.current;
        const destination = historyIndex();
        if (source?.index !== undefined && destination !== undefined && source.index !== destination) {
          restoring = true;
          history.go(source.index - destination);
        } else if (source) {
          // Older browsers cannot report the direction of a history traversal.
          history.replaceState(source.state, "", source.url);
        }
      }
    }
    document.addEventListener("click", link, true);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener(editTraversal, back);
    return () => {
      document.removeEventListener("click", link, true);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener(editTraversal, back);
    };
  }, []);
  return { changed, mark };
}
