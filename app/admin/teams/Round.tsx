import {
  Check,
  X,
  Eye,
  ArrowRight,
  Play,
  Pause,
  Square,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
  Bell,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Preview from "../../display/Preview";
import { playbackLabels } from "./ScreenControls";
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

function Slider({
  label,
  value,
  max,
  step,
  disabled,
  commit,
}: {
  label: string;
  value: number;
  max: number;
  step: number;
  disabled: boolean;
  commit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  function release(input: HTMLInputElement) {
    if (draft !== null && !disabled) commit(input.valueAsNumber);
    setDraft(null);
  }
  return (
    <input
      type="range"
      className="min-w-0 w-full"
      aria-label={label}
      step={step}
      min={0}
      max={max}
      value={draft ?? Math.min(value, max)}
      onChange={(e) => setDraft(e.currentTarget.valueAsNumber)}
      onPointerUp={(e) => release(e.currentTarget)}
      onKeyUp={(e) => release(e.currentTarget)}
      onPointerCancel={() => setDraft(null)}
      onBlur={() => setDraft(null)}
      disabled={disabled}
    />
  );
}

function Player({ game: g, actions: { run, busy } }: Props) {
  const q = g.question!,
    m = g.media;
  const audio = q.mediaType === "audio";
  const locked =
    !audio &&
    q.videoMuted &&
    !(q.videoUnmuteOnAnswer && g.phase === "revealed");
  const status = g.displayOnline ? g.displayStatus : null;
  const confirmed =
    status?.roundId === g.roundId && status.mediaId === (m?.id ?? null)
      ? status
      : null;
  const duration = m?.duration ?? 5;
  const length = audio
    ? duration
    : confirmed?.duration ||
      Math.max(0, (q.videoEnd || 0) - (q.videoStart || 0));
  const time = confirmed?.position ?? m?.position ?? 0;
  const playing = confirmed?.playback === "playing";
  const muted = confirmed?.muted ?? m?.muted ?? (!audio && q.videoMuted);
  const volume = confirmed?.volume ?? m?.volume ?? 1;
  const disabled = busy || !status?.active;
  const cmd = (action: string, data = {}) => run("media", { action, ...data });
  return (
    <div className="host-player">
      <div className="host-line justify-between text-muted text-sm">
        <span>
          {!status?.active
            ? "Активируйте игровой экран"
            : confirmed
              ? playbackLabels[confirmed.playback]
              : "Ожидаем подтверждения"}
        </span>
        <span className="tabular-nums">
          {time.toFixed(1)}
          {length > 0 && " / " + length.toFixed(1)} с
        </span>
      </div>
      {confirmed?.error && (
        <p role="alert" className="text-orange-300">
          {confirmed.error}
        </p>
      )}
      {length > 0 && (
        <Slider
          label="Позиция фрагмента"
          step={0.1}
          value={time}
          max={length}
          disabled={disabled}
          commit={(position) => cmd("seek", { position })}
        />
      )}
      {audio && (
        <div className="host-line">
          {[1, 3, 5, 10].map((n) => (
            <button
              key={n}
              disabled={disabled}
              aria-pressed={duration === n}
              className={duration === n ? "btn btn-primary" : "btn"}
              onClick={() => cmd("play", { duration: n, position: 0 })}
            >
              {n} с
            </button>
          ))}
        </div>
      )}
      <div className="host-line">
        <button
          className="btn"
          disabled={disabled}
          data-key="p"
          onClick={() =>
            playing
              ? cmd("pause", { position: time })
              : cmd("play", {
                  position: confirmed?.playback === "ended" ? 0 : time,
                })
          }
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
          {playing ? "Пауза" : "Воспроизвести"}
          <kbd aria-hidden="true">P</kbd>
        </button>
        <button className="btn" disabled={disabled} onClick={() => cmd("stop")}>
          <Square size={15} />
          Стоп
        </button>
        <button
          className="btn"
          disabled={disabled}
          onClick={() => cmd("play", { position: 0 })}
        >
          <RotateCcw size={15} />
          Повторить
        </button>
      </div>
      <div className="host-volume">
        <button
          className="btn"
          disabled={disabled || locked}
          onClick={() => cmd(muted ? "unmute" : "mute")}
        >
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          {muted ? "Включить звук" : "Без звука"}
        </button>
        <Slider
          label="Громкость"
          step={0.01}
          max={1}
          value={volume}
          disabled={disabled || locked}
          commit={(value) => cmd("volume", { volume: value })}
        />
        <span className="text-muted tabular-nums text-sm">
          {Math.round(volume * 100)}%
        </span>
      </div>
      {locked && (
        <small className="text-muted">
          {q.videoUnmuteOnAnswer
            ? "Звук включится при раскрытии ответа"
            : "Звук отключён в настройках вопроса"}
        </small>
      )}
    </div>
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
          {g.results ? (
            <strong>На экране результаты</strong>
          ) : paused ? (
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
  const disabled = actions.busy || g.status === "paused" || !!g.results;
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        document.querySelector("dialog[open], .host-menu") ||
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
        <div
          className={
            q.mediaType === "audio" || q.mediaType === "video"
              ? "host-media-preview"
              : "grid gap-2"
          }
        >
          <div className="grid gap-1">
            <p className="text-muted text-sm">
              {getCategoryDisplayName(quiz.category)} · Вопрос{" "}
              {g.questionIndex + 1} / {quiz.count} · {quiz.points} очк.
            </p>
            <h2>{quiz.title}</h2>
            <p className="host-gold">
              Ответ · <strong>{q.answer}</strong>
            </p>
          </div>
          <Preview state={g} />
        </div>
        {q.mediaType === "text" && (
          <details>
            <summary>Текст вопроса</summary>
            <p className="whitespace-pre-wrap">{q.title}</p>
          </details>
        )}
        {(q.mediaType === "audio" || q.mediaType === "video") && (
          <Player key={g.roundId} {...controls} />
        )}
      </section>
      <Queue {...controls} />
    </div>
  );
}
