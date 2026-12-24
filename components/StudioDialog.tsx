"use client";

import { X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./StudioDialog.module.css";

type Props = {
  title: string;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  children: ReactNode;
  footer: ReactNode;
};

export function StudioDialog({ title, onClose, busy, wide, children, footer }: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close();
      root.style.overflow = overflow;
    };
  }, [mounted]);

  // File selection can replace or disable the focused button.
  useLayoutEffect(() => {
    const node = dialog.current;
    if (node?.open && !node.contains(document.activeElement)) {
      document.getElementById(titleId)?.focus({ preventScroll: true });
    }
  });

  if (!mounted) return null;
  return createPortal(
    <dialog
      className={`studio ${styles.dialog} ${wide ? styles.wide : ""}`}
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id={titleId} tabIndex={-1}>{title}</h2>
        <button type="button" className="btn" aria-label="Закрыть" onClick={onClose} disabled={busy}>
          <X size={18} />
        </button>
      </header>
      <div className={styles.body}>{children}</div>
      <footer>{footer}</footer>
    </dialog>,
    document.body,
  );
}
