"use client";
import { useLayoutEffect } from "react";

// The App Router installs its popstate listener on startup. A form mounted
// later cannot reliably prevent the router from unmounting it on traversal.
export const editTraversal = "cinemusic:edit-traversal";

export function EditHistoryGuard() {
  useLayoutEffect(() => {
    function beforeRouter(event: PopStateEvent) {
      const traversal = new Event(editTraversal, { cancelable: true });
      if (!window.dispatchEvent(traversal)) event.stopImmediatePropagation();
    }
    window.addEventListener("popstate", beforeRouter, true);
    return () => window.removeEventListener("popstate", beforeRouter, true);
  }, []);
  return null;
}
