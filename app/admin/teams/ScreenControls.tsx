import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Monitor,
  MoreHorizontal,
  QrCode,
  RefreshCw,
  Link2Off,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { StudioDialog } from "@/components/StudioDialog";
import type { Actions, Session } from "./types";

export function CopyLink({
  url,
  label = "Скопировать",
}: {
  url: string;
  label?: string;
}) {
  const [done, set] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timeout = setTimeout(() => set(false), 2000);
    return () => clearTimeout(timeout);
  }, [done]);
  return (
    <button
      className="btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          set(true);
        } catch {
          prompt("Скопируйте ссылку", url);
        }
      }}
    >
      <Copy size={15} />
      {done ? "Скопировано" : label}
    </button>
  );
}

export const playbackLabels = {
  idle: "Ожидание",
  ready: "Воспроизведение готово",
  playing: "Воспроизведение",
  paused: "На паузе",
  ended: "Фрагмент завершён",
  blocked: "Воспроизведение заблокировано",
  loading: "Загрузка",
  error: "Ошибка загрузки",
};

function connection(g: Session, opening: boolean) {
  const d = g.displayStatus;
  if (!g.displayOnline) {
    if (opening) return ["Подключается", "text-orange-300"];
    return g.displaySeen
      ? ["Соединение потеряно", "text-danger"]
      : ["Не подключён", "text-muted"];
  }
  if (!d) return ["Подключён", "text-success"];
  if (d.playback === "blocked" || d.playback === "error")
    return [playbackLabels[d.playback], "text-orange-300"];
  if (!d.active) return ["Требуется активация", "text-orange-300"];
  if (d.playback === "idle") return ["Подключён", "text-success"];
  return [
    playbackLabels[d.playback],
    d.playback === "loading" ? "text-orange-300" : "text-success",
  ];
}

export function ScreenControls({
  game: g,
  actions: { busy, run },
}: {
  game: Session;
  actions: Actions;
}) {
  const [qr, showQR] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [opening, setOpening] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<Window | null>(null);
  const [label, color] = connection(g, opening);
  const url = g.displayUrl;
  const d = g.displayOnline ? g.displayStatus : null;
  useEffect(() => {
    if (!opening) return;
    if (g.displayOnline) {
      setOpening(false);
      return;
    }
    const timer = setTimeout(() => setOpening(false), 8000);
    return () => clearTimeout(timer);
  }, [opening, g.displayOnline]);
  useEffect(() => {
    if (!expanded) return;
    function close(e: Event) {
      if (e.target instanceof Node && !panel.current?.contains(e.target))
        setExpanded(false);
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, [expanded]);
  function open() {
    // Focusing the existing window preserves fullscreen, audio permissions and playback.
    let w = popup.current;
    try {
      if (!w || w.closed || w.location.href !== url) w = null;
    } catch {
      w = null;
    }
    if (!w) {
      w = window.open(
        url,
        "cinemusic-display-" + g.id,
        "popup,width=1280,height=720",
      );
      popup.current = w;
    }
    setBlocked(!w);
    if (w) {
      if (w.document.documentElement.dataset.displayReplaced === "true")
        w.location.reload();
      w.focus();
      setOpening(true);
    }
    setExpanded(false);
  }
  const openButton = (
    <button className="btn btn-primary" onClick={open} disabled={!url}>
      <Monitor size={18} />
      Открыть игровой экран
    </button>
  );
  return (
    <div className="host-line host-screen">
      <span
        role={color === "text-danger" ? "alert" : "status"}
        className={"host-connection " + color}
      >
        {label}
      </span>
      {openButton}
      <div
        ref={panel}
        className="relative"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setExpanded(false);
            button.current?.focus();
          }
        }}
      >
        <button
          ref={button}
          className="btn"
          aria-label="Управление игровым экраном"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <MoreHorizontal size={19} />
        </button>
        {expanded && (
          <div className="panel host-card host-menu">
            {url && (
              <>
                {openButton}
                <CopyLink key={url} url={url} label="Копировать ссылку" />
                <button
                  className="btn"
                  onClick={() => {
                    setExpanded(false);
                    showQR(true);
                  }}
                >
                  <QrCode size={17} />
                  Показать QR-код
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    if (g.displayOnline) {
                      setOpening(true);
                      void run("reconnectDisplay");
                      setExpanded(false);
                    } else open();
                  }}
                >
                  <RefreshCw size={17} />
                  Переподключить экран
                </button>
              </>
            )}
            <button
              className="btn text-danger"
              disabled={busy}
              onClick={() => {
                if (
                  !url ||
                  confirm(
                    "Отключить прежний экран и заменить временную ссылку?",
                  )
                ) {
                  setExpanded(false);
                  void run("rotate", { teamId: null });
                }
              }}
            >
              <Link2Off size={17} />
              {url ? "Отозвать ссылку и создать новую" : "Создать ссылку"}
            </button>
            <details>
              <summary>Диагностика экрана</summary>
              <dl className="host-diagnostics">
                <dt>WebSocket</dt>
                <dd>
                  {g.displayOnline
                    ? g.displayRtt == null
                      ? "Подключён"
                      : Math.round(g.displayRtt) + " мс"
                    : "Нет связи"}
                </dd>
                <dt>Плеер</dt>
                <dd>{d ? playbackLabels[d.playback] : "—"}</dd>
                <dt>Полный экран</dt>
                <dd>{!d ? "—" : d.fullscreen ? "Да" : "Нет"}</dd>
                <dt>Защита от сна</dt>
                <dd>{!d ? "—" : d.wakeLock ? "Активна" : "Неактивна"}</dd>
                <dt>Звук</dt>
                <dd>
                  {!d
                    ? "—"
                    : d.muted
                      ? "Выключен"
                      : Math.round(d.volume * 100) + "%"}
                </dd>
              </dl>
              {d?.error && <p className="text-orange-300">{d.error}</p>}
            </details>
          </div>
        )}
      </div>
      {blocked && (
        <small role="alert" className="text-orange-300">
          Разрешите всплывающие окна или скопируйте ссылку из меню.
        </small>
      )}
      {qr && url && (
        <StudioDialog
          title="Игровой экран"
          onClose={() => showQR(false)}
          footer={<CopyLink url={url} label="Копировать ссылку" />}
        >
          <QRCodeSVG
            value={url}
            marginSize={4}
            size={480}
            className="mx-auto h-auto max-w-full"
          />
          <p className="text-center mt-3">
            Для телевизора или второго устройства. Новый экран заменит текущий.
          </p>
        </StudioDialog>
      )}
    </div>
  );
}
