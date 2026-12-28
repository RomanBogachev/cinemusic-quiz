import {
  Check,
  X,
  Eye,
  ArrowRight,
  Play,
  Pause,
  Square,
  Undo2,
  Volume2,
  VolumeX,
  Bell,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getCategoryDisplayName } from "@/lib/categories";
import { Badge, Connection } from "./shared";
import type { Actions, Session } from "./types";
type Props = { game: Session; actions: Actions };
const labels: Record<string, string> = {
  pending: "Ожидает очереди",
  wrong: "Неправильно",
  correct: "Правильно",
  blocked: "Вопрос завершён",
  cancelled: "Вопрос завершён",
};

function Player({ game: g, actions: { run, busy } }: Props) {
  const q = g.question!,
    m = g.media,
    video = useRef<HTMLVideoElement>(null);
  const [now, set] = useState(Date.now);
  const audio = q.mediaType === "audio";
  const locked =
    !audio &&
    q.videoMuted &&
    !(q.videoUnmuteOnAnswer && g.phase === "revealed");
  const [seek, setSeek] = useState<number | null>(null);
  function commitSeek(input: HTMLInputElement) {
    if (seek !== null) void cmd("seek", { position: input.valueAsNumber });
    setSeek(null);
  }
  const length = audio
    ? m?.duration || 5
    : (q.videoEnd || 0) - (q.videoStart || 0);
  const time =
    (m?.position || 0) +
    (m?.action === "play" ? Math.max(0, now - m.at) / 1000 : 0);
  const playing = m?.action === "play" && (length <= 0 || time < length);
  const muted = m?.muted ?? q.videoMuted;
  const cmd = (action: string, data = {}) => run("media", { action, ...data });
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => set(Date.now()), 100);
    return () => clearInterval(timer);
  }, [playing]);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = true;
    v.currentTime =
      (q.videoStart || 0) +
      (m?.position || 0) +
      (playing && m?.at ? Math.max(0, Date.now() - m.at) / 1000 : 0);
    if (playing) void v.play().catch(() => {});
    else v.pause();
  }, [playing, q.videoStart, m?.id, m?.position, m?.at]);
  return (
    <>
      {!audio && (
        <video
          muted
          playsInline
          ref={video}
          className="host-stage"
          src={q.mediaFilePath || undefined}
        />
      )}
      <p className="text-muted text-sm">
        Воспроизведение на игровом экране ·{" "}
        {Math.min(time, length || time).toFixed(1)} с
      </p>
      {length > 0 && (
        <input
          type="range"
          className="w-full"
          aria-label="Позиция фрагмента"
          step={0.1}
          min={0}
          max={length}
          value={seek ?? Math.min(time, length)}
          onChange={(e) => setSeek(e.currentTarget.valueAsNumber)}
          onPointerUp={(e) => commitSeek(e.currentTarget)}
          onPointerCancel={() => setSeek(null)}
          onBlur={() => setSeek(null)}
          onKeyUp={(e) => commitSeek(e.currentTarget)}
          disabled={busy}
        />
      )}
      <div className="host-line">
        {audio &&
          [1, 3, 5, 10].map((duration) => (
            <button
              key={duration}
              disabled={busy}
              className={duration === length ? "btn btn-primary" : "btn"}
              onClick={() => cmd("play", { duration, position: 0 })}
            >
              {duration} с
            </button>
          ))}
        <button
          className="btn"
          disabled={busy}
          data-key="p"
          onClick={() => cmd(playing ? "pause" : "play")}
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
          {playing ? "Пауза" : "Воспроизвести"}
          <kbd aria-hidden="true">P</kbd>
        </button>
        <button className="btn" disabled={busy} onClick={() => cmd("stop")}>
          <Square size={15} /> Стоп
        </button>
        <button
          className="btn"
          disabled={busy || locked}
          onClick={() => cmd(muted ? "unmute" : "mute")}
        >
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          {muted ? "Включить звук" : "Без звука"}
        </button>
      </div>
    </>
  );
}

function Queue({ game: g, actions: { run, busy } }: Props) {
  const [sound, toggle] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const last = useRef(g.queue.length ? g.roundId : "");
  const [lock, set] = useState(0);

  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  const first = g.queue.length > 0;
  useEffect(() => {
    if (!first || last.current === g.roundId) return;
    last.current = g.roundId;

    const ctx = audio.current;
    if (sound && ctx) {
      const note = ctx.createOscillator(),
        gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      note.frequency.value = 880;
      note.connect(gain).connect(ctx.destination);
      note.start();
      note.stop(ctx.currentTime + 0.25);
    }
  }, [first, g.roundId, sound]);
  function decide(type: string) {
    if (Date.now() < lock) return;
    set(Date.now() + 500);
    void run(type, { teamId: g.currentTeamId });
  }
  const revealed = g.phase === "revealed";
  const winner = g.queue.find((b) => b.status === "correct");
  const current = g.teams.find((t) => t.id === g.currentTeamId);
  const scored = g.teams.find((t) => t.id === winner?.teamId);
  const points = g.awardedPoints;
  const paused = g.status === "paused";
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const node = list.current?.querySelector<HTMLElement>(
      '[aria-current="true"]',
    );
    if (node && list.current) {
      const offset = node.offsetTop - list.current.scrollTop;
      if (offset < 0 || offset + node.offsetHeight > list.current.clientHeight)
        list.current.scrollTop = node.offsetTop;
    }
  }, [g.currentTeamId]);
  return (
    <section className="panel host-card host-control">
      <div className="host-round-state" aria-live="polite" aria-atomic="true">
        <div>
          {paused ? (
            <strong>Игра на паузе</strong>
          ) : scored ? (
            <>
              <span className="text-success">Правильно · +{points}</span>
              <strong>
                <Badge team={scored} />
              </strong>
              <span className="text-muted">
                Всего {scored.points} очк. · За игру {scored.sessionPoints}
              </span>
            </>
          ) : current ? (
            <>
              <span className="host-gold">Отвечает</span>
              <strong>
                <Badge team={current} />
              </strong>
              <Connection team={current} />
            </>
          ) : (
            <>
              <strong>
                {revealed
                  ? "Ответ раскрыт"
                  : g.phase === "closed"
                    ? "Все попытки использованы"
                    : "Ожидаем ответы команд"}
              </strong>
              <span className="text-muted">
                {revealed || g.phase === "closed"
                  ? "Без начисления очков"
                  : "Доступно попыток · " + (g.teams.length - g.queue.length)}
              </span>
            </>
          )}
        </div>
        {g.canUndo && (
          <button
            className="btn host-undo"
            disabled={busy}
            onClick={() => {
              if (
                !revealed ||
                confirm(
                  "Отменить последнее решение? Ответ останется раскрытым.",
                )
              )
                void run("undo", { confirm: true });
            }}
          >
            <Undo2 size={18} />
            Отменить решение
          </button>
        )}
      </div>
      <div className="host-actions host-judge">
        <button
          className="btn host-yes"
          data-key="y"
          disabled={busy || !current}
          onClick={() => decide("correct")}
        >
          <Check />
          Правильно <kbd aria-hidden="true">Y</kbd>
        </button>
        <button
          className="btn host-no"
          data-key="n"
          disabled={busy || !current}
          onClick={() => decide("wrong")}
        >
          <X />
          Неправильно <kbd aria-hidden="true">N</kbd>
        </button>
      </div>
      <div className="host-actions">
        {revealed ? (
          <span className="host-shown">
            <Eye size={18} />
            Ответ раскрыт
          </span>
        ) : (
          <button
            className="btn host-reveal"
            data-key="r"
            disabled={busy}
            onClick={() => run("reveal")}
          >
            <Eye size={18} />
            Показать ответ<kbd aria-hidden="true">R</kbd>
          </button>
        )}
        <button
          className="btn host-next"
          data-key="a"
          disabled={busy || (!revealed && !winner)}
          onClick={() => run("next")}
        >
          <ArrowRight size={18} />
          Следующий вопрос<kbd aria-hidden="true">A</kbd>
        </button>
      </div>
      <div className="host-line justify-between host-queue-heading">
        <h2>
          Очередь{" "}
          <span className="text-muted">
            {g.queue.length} / {g.teams.length}
          </span>
        </h2>
        <label className="host-line text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={sound}
            onChange={(e) => {
              if (e.target.checked && window.AudioContext) {
                audio.current ??= new AudioContext();
                void audio.current.resume();
              }
              toggle(e.target.checked);
            }}
          />
          <Bell size={16} /> Сигнал
        </label>
      </div>
      {!g.queue.length && (
        <div className="host-empty">
          <Users size={20} />
          Нажатий пока нет
        </div>
      )}
      <ol className="host-list" ref={list} aria-label="Очередь ответов">
        {g.queue.map((b) => {
          const team = g.teams.find((t) => t.id === b.teamId)!;
          const active = team.id === g.currentTeamId;
          return (
            <li
              key={team.id}
              className="host-buzz"
              aria-current={active}
              style={{ borderColor: active ? team.color : undefined }}
            >
              <span className="host-rank">{b.position}</span>
              <div>
                <Badge team={team} />
                <small
                  className={
                    active
                      ? "host-gold"
                      : b.status === "correct"
                        ? "text-success"
                        : b.status === "wrong"
                          ? "text-danger"
                          : "text-muted"
                  }
                >
                  {active ? "Отвечает" : labels[b.status]}
                </small>
              </div>
              <div className="text-right">
                <small>
                  {b.delay > 0 ? "+" : ""}
                  {b.delay} мс
                </small>
                <Connection team={team} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Round({ game: g, actions }: Props) {
  const q = g.question!,
    quiz = g.quizzes[g.quizIndex];
  const disabled = actions.busy || g.status === "paused";
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (!/^Key[YNPRA]$/.test(e.code)) return;
      document
        .querySelector<HTMLButtonElement>(
          '[data-key="' + e.code.slice(-1).toLowerCase() + '"]',
        )
        ?.click();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const controls = { game: g, actions: { ...actions, busy: disabled } };
  return (
    <div className="host-columns host-round">
      <section className="panel host-card">
        <div className="host-line justify-between">
          <p className="text-muted">
            {getCategoryDisplayName(quiz.category)} · Вопрос{" "}
            {g.questionIndex + 1} / {quiz.count} · {quiz.points} очк.
          </p>
        </div>
        <h2>{quiz.title}</h2>
        {q.mediaType === "image" ? ( // eslint-disable-next-line @next/next/no-img-element
          <img
            src={q.mediaFilePath || undefined}
            alt="Вопрос"
            className="host-stage"
          />
        ) : q.mediaType === "text" ? (
          <p className="text-lg whitespace-pre-wrap">{q.title}</p>
        ) : (
          <Player key={g.roundId} game={g} actions={actions} />
        )}
        <p className="host-gold text-lg">
          Ответ · <strong>{q.answer}</strong>
        </p>
      </section>
      <Queue {...controls} />
    </div>
  );
}
