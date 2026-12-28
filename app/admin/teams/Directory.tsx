import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Plus,
  Trophy,
  X,
} from "lucide-react";
import { StudioDialog } from "@/components/StudioDialog";
import type { Actions, Catalog, Club, Picked } from "./types";
import { AddQuiz, Badge, statuses } from "./shared";

const palette = [
  "#f1bc64",
  "#8db6ff",
  "#8ce3be",
  "#df9bf5",
  "#fa8189",
  "#80deea",
  "#c6d562",
  "#f79f81",
];
type Props = { catalog: Catalog; actions: Actions };
export function Directory({ catalog, actions }: Props) {
  const [edit, select] = useState<string | null>(null);
  const [archive, setArchive] = useState(false);
  const [creating, create] = useState(false);
  const teams = catalog.teams
    .filter((t) => !!t.archived === archive)
    .sort((a, b) => b.points - a.points);
  const team = catalog.teams.find((t) => t.id === edit);
  return (
    <>
      <div className="studio-heading">
        <h1>Команды</h1>
        <div className="host-line">
          <button className="btn" onClick={() => select("")}>
            <Plus size={16} />
            Создать команду
          </button>
          <button className="btn btn-primary" onClick={() => create(true)}>
            <Trophy size={16} />
            Создать сессию
          </button>
        </div>
      </div>
      <div className="host-columns">
        <section className="panel host-card">
          <div className="host-line justify-between">
            <h2>{archive ? "Архив команд" : "Общий рейтинг"}</h2>
            <button
              className="studio-link"
              onClick={() => setArchive(!archive)}
            >
              {archive ? "Активные команды" : "Архив"}
            </button>
          </div>
          {!teams.length && (
            <p className="text-muted">
              {archive
                ? "Архив пуст"
                : "Создайте команды для первой игры. Набранные очки сохраняются между сессиями."}
            </p>
          )}
          {teams.map((t) => (
            <button
              key={t.id}
              className="host-entry"
              onClick={() => select(t.id)}
            >
              <span className="text-muted">
                {teams.findIndex((x) => x.points === t.points) + 1}
              </span>
              <div className="flex-1">
                <Badge team={t} />
                <p className="text-muted text-sm">
                  Сессий {t.sessions} · Квизов {t.quizzes}
                </p>
              </div>
              <b className="host-gold">{t.points} очк.</b>
              <ChevronRight size={17} />
            </button>
          ))}
        </section>
        <section className="panel host-card">
          <h2>Игровые сессии</h2>
          {!catalog.sessions.length && (
            <p className="text-muted">
              Здесь можно продолжить игру или посмотреть итоги завершённой
              сессии.
            </p>
          )}
          {[...catalog.sessions]
            .sort(
              (a, b) =>
                Number(["completed", "cancelled"].includes(a.status)) -
                Number(["completed", "cancelled"].includes(b.status)),
            )
            .map((s) => (
              <Link
                className="host-entry"
                key={s.id}
                href={"/admin/teams?session=" + s.id}
              >
                <strong className="flex-1">{s.name}</strong>
                <small
                  className={
                    s.status === "active" ? "text-success" : "text-muted"
                  }
                >
                  {statuses[s.status]}
                </small>
                <ChevronRight size={17} />
              </Link>
            ))}
        </section>
      </div>
      {edit !== null && (!edit || team) && (
        <TeamDialog
          team={team}
          actions={actions}
          catalog={catalog}
          close={() => select(null)}
        />
      )}
      {creating && (
        <SessionDialog
          actions={actions}
          catalog={catalog}
          close={() => create(false)}
        />
      )}
    </>
  );
}

function TeamDialog({
  team: t,
  catalog,
  actions: { run, busy, error },
  close,
}: Props & { team?: Club; close: () => void }) {
  const [color, setColor] = useState(
    t?.color ||
      palette.find((c) => !catalog.teams.some((team) => team.color === c)) ||
      palette[catalog.teams.length % palette.length],
  );
  const teamId = t?.id;
  async function change(type: string, question: string) {
    if (
      confirm(question) &&
      (await run(type, { teamId, archived: !t?.archived }))
    )
      close();
  }
  return (
    <StudioDialog
      title={t ? t.name : "Создать команду"}
      busy={busy}
      onClose={close}
      footer={
        <>
          <span className="text-danger mr-auto" role="alert">
            {error}
          </span>
          <button
            form="team-details"
            className="btn btn-primary"
            disabled={busy}
          >
            Сохранить
          </button>
        </>
      }
    >
      <div className="grid gap-5">
        <form
          id="team-details"
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const name = new FormData(e.currentTarget).get("name");
            if (
              await run(t ? "editTeam" : "createTeam", { teamId, color, name })
            )
              close();
          }}
        >
          <label>
            Название команды
            <input
              className="input w-full mt-1"
              name="name"
              defaultValue={t?.name}
              required
              maxLength={60}
            />
          </label>
          <div className="host-line">
            Цвет
            {palette.map((c) => (
              <button
                type="button"
                className="w-7 h-7 rounded-full"
                aria-label={"Цвет " + c}
                aria-pressed={color === c}
                style={{
                  background: c,
                  outline: c === color ? "2px solid white" : undefined,
                  outlineOffset: 2,
                }}
                onClick={() => setColor(c)}
                key={c}
              />
            ))}
            <input
              aria-label="Другой цвет"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
        </form>
        {t && (
          <>
            <div>
              <Badge team={t} /> · <b className="host-gold">{t.points} очк.</b>{" "}
              · Создана {new Date(t.createdAt).toLocaleDateString("ru")}
              <p className="text-muted">
                Попыток {t.attempts} · Правильно {t.correct} · Неправильно{" "}
                {t.wrong} · Сессий {t.sessions} · Квизов {t.quizzes}
              </p>
            </div>
            <form
              className="host-line"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  data = new FormData(form),
                  delta = Number(data.get("delta"));
                if (
                  delta &&
                  confirm("Изменить счёт на " + delta + "?") &&
                  (await run("adjust", {
                    teamId,
                    delta,
                    reason: data.get("reason"),
                  }))
                )
                  form.reset();
              }}
            >
              <input
                aria-label="Изменение очков"
                name="delta"
                type="number"
                placeholder="± очки"
                min="-1000000"
                max="1000000"
                className="input !w-28"
                required
              />
              <input
                aria-label="Причина"
                name="reason"
                placeholder="Причина корректировки"
                className="input flex-1"
                maxLength={200}
                required
              />
              <button className="btn" disabled={busy}>
                Изменить счёт
              </button>
            </form>
            <div>
              <h3 className="mb-2 font-semibold">История начислений</h3>
              <div className="max-h-60 overflow-auto">
                {catalog.history
                  .filter((e) => e.teamId === teamId)
                  .map((e) => (
                    <div
                      key={e.id}
                      className="host-line border-t border-white/10 py-2"
                    >
                      <small className="text-muted">
                        {new Date(e.createdAt).toLocaleString("ru")}
                      </small>
                      <div className="flex-1">
                        {e.reason || e.type}
                        <p className="text-muted text-sm">
                          {[
                            catalog.sessions.find((s) => s.id === e.sessionId)
                              ?.name,
                            catalog.topics.find((q) => q.id === e.topicId)
                              ?.title,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <strong>
                        {e.delta > 0 ? "+" : ""}
                        {e.delta}
                      </strong>
                    </div>
                  ))}
                {!catalog.history.some((e) => e.teamId === teamId) && (
                  <p className="text-muted">Операций пока нет</p>
                )}
              </div>
            </div>
            <div className="host-line">
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  change(
                    "archive",
                    t.archived
                      ? "Вернуть команду в игру?"
                      : "Архивировать команду?",
                  )
                }
              >
                {t.archived ? "Вернуть из архива" : "Архивировать команду"}
              </button>
              <button
                className="btn"
                disabled={busy || !t.points}
                onClick={() =>
                  change(
                    "reset",
                    "Сбросить накопленные очки? История сохранится.",
                  )
                }
              >
                Сбросить очки
              </button>
              <button
                className="btn text-danger"
                disabled={busy}
                onClick={() =>
                  change(
                    "deleteTeam",
                    "Удалить команду навсегда? Итоги прошлых игр сохранятся.",
                  )
                }
              >
                Удалить команду
              </button>
            </div>
          </>
        )}
      </div>
    </StudioDialog>
  );
}

function SessionDialog({
  catalog,
  actions: { busy, run, error },
  close,
}: Props & { close: () => void }) {
  const [quizzes, set] = useState<Picked[]>([]);
  const active = catalog.teams.filter((t) => !t.archived);
  const [selected, select] = useState<string[]>([]);
  const router = useRouter();
  const [name] = useState(() =>
    new Date().toLocaleString("ru", {
      dateStyle: "medium",
      timeStyle: "short",
    }),
  );
  function move(i: number, to: number) {
    const next = [...quizzes];
    next.splice(to, 0, ...next.splice(i, 1));
    set(next);
  }
  return (
    <StudioDialog
      title="Новая игровая сессия"
      busy={busy}
      onClose={close}
      footer={
        <>
          <span className="text-danger mr-auto" role="alert">
            {error}
          </span>
          <button
            form="new-session"
            className="btn btn-primary"
            disabled={busy || !quizzes.length || !selected.length}
          >
            Перейти в лобби
          </button>
        </>
      }
    >
      <form
        className="grid gap-4"
        id="new-session"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const ack = await run("createSession", {
            name: data.get("name"),
            teamIds: data.getAll("team"),
            quizzes,
          });
          if (ack?.sessionId)
            router.push("/admin/teams?session=" + ack.sessionId);
        }}
      >
        <label>
          Название сессии
          <input
            name="name"
            className="input mt-1 w-full"
            required
            maxLength={120}
            defaultValue={name}
          />
        </label>
        <fieldset>
          <legend className="mb-2">
            Участники · {selected.length} / {active.length}
          </legend>
          <div className="host-line">
            {active.map((t) => (
              <label
                key={t.id}
                className="host-line rounded-lg bg-white/5 px-3 py-2 cursor-pointer"
              >
                <input
                  type="checkbox"
                  name="team"
                  value={t.id}
                  checked={selected.includes(t.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...selected, t.id]
                        : selected.filter((id) => id !== t.id),
                    )
                  }
                />
                <Badge team={t} />
              </label>
            ))}
            {active.length > 1 && (
              <button
                type="button"
                className="studio-link"
                onClick={() =>
                  select(
                    selected.length === active.length
                      ? []
                      : active.map((t) => t.id),
                  )
                }
              >
                {selected.length === active.length
                  ? "Снять выбор"
                  : "Выбрать всех"}
              </button>
            )}
            {!active.length && (
              <p className="text-muted">Сначала создайте команду</p>
            )}
          </div>
        </fieldset>
        <h3>Квизы и очки за правильный ответ · {quizzes.length}</h3>
        {quizzes.map((q, i) => (
          <div className="host-line host-picked" key={q.topicId}>
            <span className="flex-1">
              {i + 1}. {catalog.topics.find((t) => t.id === q.topicId)?.title}
            </span>
            <input
              aria-label={"Стоимость квиза " + (i + 1)}
              name="points"
              className="input !w-24"
              type="number"
              min="1"
              max="10000"
              required
              defaultValue={q.points}
              onChange={(e) =>
                set(
                  quizzes.map((item) =>
                    item === q
                      ? { ...q, points: Number(e.target.value) }
                      : item,
                  ),
                )
              }
            />
            <button
              className="btn"
              type="button"
              aria-label="Выше"
              disabled={!i}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              className="btn"
              type="button"
              aria-label="Ниже"
              disabled={i === quizzes.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              className="btn"
              type="button"
              aria-label="Убрать"
              onClick={() => set(quizzes.filter((item) => item !== q))}
            >
              <X size={15} />
            </button>
          </div>
        ))}
        <AddQuiz
          topics={catalog.topics}
          selected={quizzes}
          onAdd={(q) => set([...quizzes, q])}
        />
      </form>
    </StudioDialog>
  );
}
