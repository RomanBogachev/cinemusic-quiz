"use client";
import { useRef, useState } from "react";
import { useGame } from "@/lib/useGame";
import { Directory } from "./Directory";
import { Console } from "./Console";
import type { Actions, Catalog, Session } from "./types";

export function Workspace({ sessionId }: { sessionId: string }) {
  const { state, connected, error, send } = useGame<Catalog | Session>("host", sessionId);
  const lock = useRef(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const actions: Actions = {
    busy: sending || !connected,
    error: error || message,
    run: async (type, data = {}) => {
      if (lock.current || !connected) return null;
      lock.current = true;
      setSending(true);
      setMessage("");
      try {
        return (await send({ type, ...data })) ?? {};
      } catch (e) {
        setMessage(
          e instanceof Error ? e.message : "Не удалось выполнить действие",
        );
        return null;
      } finally {
        lock.current = false;
        setSending(false);
      }
    },
  };
  return (
    <div className="host-desk">
      {actions.error ? (
        <p className="host-alert" role="alert">
          {actions.error}
        </p>
      ) : !connected ? (
        <p className="host-alert" role="status">
          Подключаемся к игровой сессии…
        </p>
      ) : null}
      {state &&
        ("quizzes" in state ? (
          <Console game={state} actions={actions} />
        ) : (
          <Directory catalog={state} actions={actions} />
        ))}
    </div>
  );
}
