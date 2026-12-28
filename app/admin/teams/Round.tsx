import { useEffect, useRef, useState } from "react";
import { getCategoryDisplayName } from "@/lib/categories";
import { Badge, Connection } from "./shared";
import type { Actions, Session } from "./types";
type Props = { game: Session; actions: Actions };
const labels: Record<string, string> = {
  waiting: "До открытия",
  open: "Приём открыт",
  answering: "Приём открыт",
  closed: "Приём закрыт",
  revealed: "Ответ раскрыт",
  wrong: "Неправильно",
  correct: "Правильно",
  blocked: "Закрыто",
  cancelled: "Решение отменено",
  pending: "В очереди",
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
          {playing ? "Пауза ⟨P⟩" : "Играть ⟨P⟩"}
        </button>
        <button className="btn" disabled={busy} onClick={() => cmd("stop")}>
          Стоп
        </button>
        <button
          className="btn"
          disabled={busy || locked}
          onClick={() => cmd(muted ? "unmute" : "mute")}
        >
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
  const [alert, show] = useState(false);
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
    show(true);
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
    const timer = setTimeout(() => show(false), 2300);
    return () => {
      clearTimeout(timer);
      show(false);
    };
  }, [first, g.roundId, sound]);
  function decide(type: string) {
    if (Date.now() < lock) return;
    set(Date.now() + 500);
    void run(type, { teamId: g.currentTeamId });
  }
  return (
    <section className="panel host-card">
      <div className="host-line justify-between">
        <h2>Очередь ответов</h2>
        <label className="host-line text-muted">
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
          Сигнал
        </label>
      </div>
      {!g.queue.length && <p className="text-muted">Нажатий пока нет</p>}
      {g.queue.every((b) => b.status === "wrong") &&
        g.queue.length === g.teams.length && (
          <p className="text-orange-300">Все попытки использованы</p>
        )}
      {g.queue.map((b) => {
        const team = g.teams.find((t) => t.id === b.teamId)!;
        const current = b.teamId === g.currentTeamId;
        return (
          <div
            key={team.id}
            className="host-buzz"
            style={{ borderColor: current ? team.color : undefined }}
          >
            <div className="host-line justify-between">
              <strong>
                {b.position}. <Badge team={team} />
              </strong>
              <small>+{(b.delay / 1000).toFixed(3)} с</small>
            </div>
            <div className="host-line justify-between">
              <small
                className={
                  b.status === "correct"
                    ? "text-success"
                    : b.status === "wrong"
                      ? "text-danger"
                      : "text-orange-300"
                }
              >
                {current ? "Отвечает" : labels[b.status]}
              </small>
              <Connection team={team} />
            </div>
            {current && (
              <div className="host-line mt-2">
                <button
                  className="btn host-yes"
                  data-key="y"
                  disabled={busy}
                  onClick={() => decide("correct")}
                >
                  Правильно ⟨Y⟩
                </button>
                <button
                  className="btn host-no"
                  data-key="n"
                  disabled={busy}
                  onClick={() => decide("wrong")}
                >
                  Неправильно ⟨N⟩
                </button>
              </div>
            )}
          </div>
        );
      })}
      {alert && (
        <strong role="status" className="host-first">
          Первыми нажали ·{" "}
          {g.teams.find((t) => t.id === g.queue[0]?.teamId)?.name}
        </strong>
      )}
      {g.canUndo && (
        <button
          className="btn"
          disabled={busy}
          onClick={() => {
            if (
              g.phase !== "revealed" ||
              confirm("Отменить последнее решение? Ответ останется раскрытым.")
            )
              void run("undo", { confirm: true });
          }}
        >
          Отменить решение
        </button>
      )}
    </section>
  );
}

export function Round({ game: g, actions }: Props) {
  const { run, busy } = actions;
  const q = g.question!,
    quiz = g.quizzes[g.quizIndex];
  const opened = ["open", "answering"].includes(g.phase);
  const revealed = g.phase === "revealed";
  const available =
    !revealed &&
    !g.queue.some((b) => b.status === "correct") &&
    (g.queue.length < g.teams.length ||
      g.queue.some((b) => b.status === "pending"));
  const disabled = busy || g.status === "paused";
  function advance(skip: boolean) {
    const unchecked = g.queue.some((b) => b.status === "pending");
    if (
      (unchecked || skip) &&
      !confirm(
        skip
          ? "Завершить текущий квиз?"
          : "Перейти дальше без проверки оставшихся ответов?",
      )
    )
      return;
    void run(skip ? "skipQuiz" : "next", { confirm: unchecked || skip });
  }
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
    <div className="host-columns">
      <section className="panel host-card">
        <div className="host-line justify-between">
          <p className="text-muted">
            {getCategoryDisplayName(quiz.category)} · Вопрос{" "}
            {g.questionIndex + 1} / {quiz.count} · {quiz.points} очк.
          </p>
          <strong
            className={opened && !disabled ? "text-success" : "host-gold"}
          >
            {g.status === "paused" ? "Пауза" : labels[g.phase]}
          </strong>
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
        <div className="host-line">
          <button
            className={opened ? "btn" : "btn btn-primary"}
            disabled={disabled || (!opened && !available)}
            onClick={() => run(opened ? "close" : "open")}
          >
            {opened ? "Закрыть приём" : "Открыть приём"}
          </button>
          <button
            className="btn"
            data-key="r"
            disabled={disabled || revealed}
            onClick={() => {
              if (!g.currentTeamId || confirm("Раскрыть ответ до проверки?"))
                void run("reveal");
            }}
          >
            Показать ответ ⟨R⟩
          </button>
          <button
            className="btn"
            data-key="a"
            disabled={disabled}
            onClick={() => advance(false)}
          >
            Следующий вопрос ⟨A⟩
          </button>
          <button
            className="studio-link"
            disabled={disabled}
            onClick={() => advance(true)}
          >
            Завершить квиз
          </button>
        </div>
      </section>
      <Queue {...controls} />
    </div>
  );
}
