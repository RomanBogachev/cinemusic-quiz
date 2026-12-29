"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Role = "host" | "display" | "team";
export type DisplayStatus = {
  active: boolean;
  fullscreen: boolean;
  wakeLock: boolean;
  playback: "idle" | "ready" | "playing" | "paused" | "ended" | "blocked" | "loading" | "error";
  position: number;
  duration: number;
  muted: boolean;
  volume: number;
  error?: string;
  mediaId: string | null;
  roundId: string | null;
};
type Ack = { position?: number; sessionId?: string; teamId?: string };
type Pending = { resolve: (value: Ack) => void; reject: (error: Error) => void; timer: number };
type Command = { type: string; id?: string; [key: string]: unknown };
type Message<T> =
  | { type: "ack"; id: string; result?: Ack; error?: string }
  | { type: "state"; state: T }
  | { type: "telemetry"; version: number; status: DisplayStatus }
  | { type: "denied"; error: string }
  | { type: "pong"; at: number };

function unique() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
}
function deviceId() {
  const key = "cinemusic.device";
  const device = localStorage.getItem(key) || unique();
  localStorage.setItem(key, device);
  return device;
}

export function useGame<T extends object>(role: Role, sessionId = "") {
  const [state, setState] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const [rtt, setRtt] = useState(0);
  const [connection, setConnection] = useState(0);
  const telemetry = useRef<(status: DisplayStatus) => void>();
  const report = useCallback((status: DisplayStatus) => telemetry.current?.(status), []);
  const socket = useRef<WebSocket | null>(null);
  const pending = useRef(new Map<string, Pending>());
  useEffect(() => {
    let stopped = false,
      attempt = 0,
      retry = 0,
      last = 0;
    const requests = pending.current;
    const token = location.hash.slice(1);
    let device: string | undefined;
    let resume = false;
    if (role === "display") device = unique();
    if (role !== "host" && !token) {
      setError("Откройте полную ссылку от ведущего.");
      return;
    }
    if (role === "team") {
      try {
        device = deviceId();
      } catch {
        setError("Разрешите хранение данных сайта для подключения.");
        return;
      }
    }
    function connect() {
      if (stopped) return;
      const ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/team-ws",
      );
      socket.current = ws;
      let first = true;
      let reportTimer = 0;
      let lastReport = 0;
      let version: unknown;
      let latest: DisplayStatus | undefined;
      // Coalesce bursts from player events. Limit progress updates to five per second.
      function flush() {
        reportTimer = 0;
        if (!latest || stopped || socket.current !== ws || ws.readyState !== 1) return;
        ws.send(JSON.stringify({ type: "displayStatus", version, status: latest }));
        lastReport = Date.now();
      }
      last = Date.now();
      ws.onopen = () => {
        if (stopped) return ws.close();
        ws.send(
          JSON.stringify({ role, sessionId, device, resume, token: role === "host" ? undefined : token }),
        );
      };
      ws.onmessage = (e) => {
        if (stopped || socket.current !== ws) return;
        const msg: Message<T> = JSON.parse(e.data);
        last = Date.now();
        if (msg.type === "state") {
          if (role === "display") {
            version = "version" in msg.state ? msg.state.version : undefined;
            if (first) {
              first = false;
              resume = true;
              setConnection((count) => count + 1);
              telemetry.current = (status) => {
                latest = status;
                if (!reportTimer)
                  reportTimer = window.setTimeout(flush, Math.max(0, 200 + lastReport - Date.now()));
              };
            }
          }
          attempt = 0;
          setState(msg.state);
          setConnected(true);
          setError("");
        } else if (msg.type === "telemetry" && role === "host") {
          setState((old) =>
            old && "version" in old && old.version === msg.version
              ? { ...old, displayStatus: msg.status }
              : old,
          );
        } else if (msg.type === "denied") {
          stopped = true;
          if (role === "display") document.documentElement.dataset.displayReplaced = "true";
          setConnected(false);
          setError(msg.error);
          setState(null);
        } else if (msg.type === "pong") setRtt(Math.max(0, last - msg.at));
        else if (msg.type === "ack") {
          const item = requests.get(msg.id);
          if (!item) return;
          clearTimeout(item.timer);
          requests.delete(msg.id);
          if (msg.error) item.reject(new Error(msg.error));
          else item.resolve(msg.result || {});
        }
      };
      ws.onclose = (e) => {
        clearTimeout(reportTimer);
        if (socket.current !== ws) return;
        telemetry.current = undefined;
        setConnected(false);
        for (const item of requests.values()) {
          clearTimeout(item.timer);
          item.reject(new Error("Связь потеряна. Проверьте состояние игры."));
        }
        requests.clear();
        if (!stopped && ![4003, 4000].includes(e.code)) {
          setError("Нет связи с сервером. Восстанавливаем соединение…");
          retry = window.setTimeout(connect, Math.min(5000, 300 * 2 ** attempt++) + Math.random() * 200);
        }
      };
    }
    // The legacy audio endpoint accepts only a scoped HttpOnly display cookie.
    async function init() {
      if (role === "display") {
        try {
          const response = await fetch("/api/game/display", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
            signal: AbortSignal.timeout?.(6000),
          });
          if (response.status === 403) {
            setError("Нет доступа. Запросите новую ссылку у ведущего.");
            return;
          }
          if (!response.ok) throw Error();
        } catch {
          if (!stopped) {
            setError("Восстанавливаем соединение…");
            retry = window.setTimeout(init, 2500);
          }
          return;
        }
      }
      connect();
    }
    // A named window navigated to a rotated link only receives a hashchange.
    function changeLink() {
      if (location.hash.slice(1) !== token) location.reload();
    }
    if (role === "display") {
      delete document.documentElement.dataset.displayReplaced;
      window.addEventListener("hashchange", changeLink);
    }
    void init();
    function check() {
      const ws = socket.current;
      if (!ws) return;
      if (Date.now() - last > 10000) {
        setConnected(false);
        ws.close();
      } else if (ws.readyState === 1) ws.send(JSON.stringify({ type: "ping", at: Date.now() }));
    }
    const heartbeat = window.setInterval(check, 3000);
    function offline() {
      setConnected(false);
      socket.current?.close();
    }
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(heartbeat);
      window.removeEventListener("hashchange", changeLink);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", check);
      socket.current?.close();
    };
  }, [role, sessionId]);
  const version = state && "version" in state ? state.version : undefined;
  const send = useCallback(
    (command: Command) =>
      new Promise<Ack>((resolve, reject) => {
        const ws = socket.current;
        if (!connected || !navigator.onLine || ws?.readyState !== 1)
          return reject(new Error("Нет связи с сервером"));
        const id = command.id || unique();
        const timer = window.setTimeout(() => {
          pending.current.delete(id);
          ws.close();
          reject(new Error("Нет подтверждения. Сверяем состояние с сервером."));
        }, 8000);
        pending.current.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify({ ...command, id, sessionId, version }));
      }),
    [connected, sessionId, version],
  );
  return { state, connected, error, send, rtt, report, connection };
}
