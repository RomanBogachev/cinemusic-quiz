import { useState } from "react";
import Link from "next/link";
import {
  Monitor,
  Pause,
  Play,
  Trophy,
  SkipForward,
  ArrowUp,
  ArrowDown,
  Copy,
  ExternalLink,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { StudioDialog } from "@/components/StudioDialog";
import type { Actions, Member, Session } from "./types";
import { AddQuiz, Badge, Connection, statuses } from "./shared";
import { Round } from "./Round";

type Props = { game: Session; actions: Actions };
function CopyLink({ url }: { url: string }) {
  const [done, set] = useState(false);
  return (
    <button
      className="btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          set(true);
          setTimeout(() => set(false), 2000);
        } catch {
          prompt("Скопируйте ссылку", url);
        }
      }}
    >
      <Copy size={15} />
      {done ? "Скопировано" : "Скопировать"}
    </button>
  );
}

function Invitation({
  game,
  actions: { run, busy },
  team: t,
}: Props & { team: Member }) {
  const [zoom, set] = useState(false);
  function manage(type: string, question: string) {
    if (confirm(question)) void run(type, { teamId: t.id });
  }
  return (
    <div className="panel host-card">
      <div className="host-line justify-between">
        <Badge team={t} />
        <Connection team={t} />
      </div>
      {game.testing && (
        <strong
          role="status"
          className={game.tests[t.id] ? "text-success" : "text-muted"}
        >
          {game.tests[t.id]
            ? "Принято нажатий · " + game.tests[t.id]
            : "Ожидаем нажатия"}
        </strong>
      )}
      {t.url ? (
        <>
          <button
            className="mx-auto"
            aria-label={"Увеличить QR-код · " + t.name}
            onClick={() => set(true)}
          >
            <QRCodeSVG value={t.url} marginSize={4} size={160} />
          </button>
          {zoom && (
            <StudioDialog
              title={t.name}
              onClose={() => set(false)}
              footer={<CopyLink url={t.url} />}
            >
              <QRCodeSVG
                value={t.url}
                marginSize={4}
                size={600}
                className="mx-auto h-auto max-w-full"
              />
            </StudioDialog>
          )}
          <div className="host-line justify-center">
            <CopyLink url={t.url} key={t.url} />
            <a
              className="studio-link"
              target="_blank"
              rel="noreferrer"
              href={t.url}
            >
              Открыть кнопку <ExternalLink size={14} />
            </a>
          </div>
        </>
      ) : (
        <p className="text-muted">Нет активной ссылки</p>
      )}
      <details>
        <summary>Управление доступом</summary>
        <div className="host-line mt-2">
          <button
            className="studio-link"
            disabled={busy}
            onClick={() =>
              manage(
                "rotate",
                "Выпустить новую ссылку и отключить прежнее устройство?",
              )
            }
          >
            Новая ссылка
          </button>
          {t.url && (
            <button
              className="studio-link"
              disabled={busy}
              onClick={() =>
                manage("revoke", "Отозвать ссылку и отключить команду?")
              }
            >
              Отозвать
            </button>
          )}
          {t.device && (
            <button
              className="studio-link"
              disabled={busy}
              onClick={() =>
                manage(
                  "disconnect",
                  "Отключить устройство и выдать новую ссылку для замены?",
                )
              }
            >
              Отключить устройство
            </button>
          )}
        </div>
      </details>
    </div>
  );
}

function Playlist({ game: g, actions: { busy, run } }: Props) {
  const first = g.status === "lobby" ? 0 : g.quizIndex + 1;
  return (
    <details className="panel host-card">
      <summary>Порядок и стоимость квизов · {g.quizzes.length}</summary>
      <div className="grid gap-3 mt-4">
        {g.quizzes.map((q, index) => (
          <div key={index} className="host-line">
            <span className="flex-1">
              {index + 1}. {q.title} · {q.count} вопр.
            </span>
            {index >= first ? (
              <>
                <form
                  className="host-line"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("price", {
                      index,
                      points: Number(
                        new FormData(e.currentTarget).get("points"),
                      ),
                    });
                  }}
                >
                  <input
                    name="points"
                    aria-label="Очки"
                    className="input !w-24"
                    key={q.topicId + ":" + q.points}
                    type="number"
                    defaultValue={q.points}
                    min={1}
                    max={10000}
                    required
                  />
                  <button className="btn" disabled={busy}>
                    Применить
                  </button>
                </form>
                <button
                  className="btn"
                  aria-label="Выше"
                  disabled={busy || index === first}
                  onClick={() => run("moveQuiz", { index, to: index - 1 })}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  className="btn"
                  aria-label="Ниже"
                  disabled={busy || index === g.quizzes.length - 1}
                  onClick={() => run("moveQuiz", { index, to: index + 1 })}
                >
                  <ArrowDown size={16} />
                </button>
              </>
            ) : (
              <span>{q.points} очк.</span>
            )}
          </div>
        ))}
        {g.question && (
          <button
            className="btn justify-self-start"
            disabled={busy || g.status === "paused"}
            onClick={() =>
              confirm(
                "Завершить текущий квиз и пропустить оставшиеся вопросы?",
              ) && run("skipQuiz", { confirm: true })
            }
          >
            <SkipForward size={16} />
            Завершить квиз
          </button>
        )}
        <AddQuiz
          topics={g.topics}
          selected={g.quizzes}
          disabled={busy}
          onAdd={(q) => run("addQuiz", q)}
        />
      </div>
    </details>
  );
}

const modes = [
  ["quiz", "Квиз"],
  ["session", "Сессия"],
  ["total", "Общий рейтинг"],
];
function Scoreboard({
  game: g,
  actions: { busy, run },
  live,
}: Props & { live: boolean }) {
  const [sort, set] = useState("session");
  const field =
    sort === "quiz"
      ? "quizPoints"
      : sort === "total"
        ? "points"
        : "sessionPoints";
  const teams = [...g.teams].sort((a, b) => b[field] - a[field]);
  return (
    <section className="panel host-card">
      <div className="host-line justify-between">
        <h2 className="host-line">
          <Trophy size={20} className="text-purple-300" />
          Результаты
        </h2>
        {live && (
          <div className="host-line">
            На экран
            {modes.map(([mode, label]) => (
              <button
                key={mode}
                className="btn host-results"
                aria-pressed={g.results === mode}
                disabled={busy}
                onClick={() => run("results", { mode })}
              >
                <Trophy size={16} /> {label}
              </button>
            ))}
            {g.results && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => run("results", { mode: null })}
              >
                Вернуть игру
              </button>
            )}
          </div>
        )}
      </div>
      <div className="overflow-auto">
        <table className="host-table">
          <thead>
            <tr>
              <th>Команда</th>
              {modes.map(([mode, label]) => (
                <th key={mode}>
                  <button
                    className={sort === mode ? "host-gold" : ""}
                    onClick={() => set(mode)}
                  >
                    {label}
                    {sort === mode ? " ↓" : ""}
                  </button>
                </th>
              ))}
              {live && <th>Подключение</th>}
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => (
              <tr key={t.id}>
                <td>
                  {teams.findIndex((x) => x[field] === t[field]) + 1}.{" "}
                  <Badge team={t} />
                </td>
                <td>{t.quizPoints}</td>
                <td>{t.sessionPoints}</td>
                <td>{t.points}</td>
                {live && (
                  <td>
                    <Connection team={t} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Console(props: Props) {
  const {
    game: g,
    actions: { busy, run },
  } = props;
  const lobby = g.status === "lobby",
    live = ["active", "paused"].includes(g.status);
  const screenLinks = g.displayUrl && (
    <>
      <a className="btn" href={g.displayUrl} target="_blank" rel="noreferrer">
        <Monitor size={16} />
        Игровой экран
      </a>
      <CopyLink url={g.displayUrl} />
    </>
  );
  const invites = (
    <div className="host-invites">
      {g.teams.map((t) => (
        <Invitation key={t.id} {...props} team={t} />
      ))}
    </div>
  );
  return (
    <div className="grid gap-4">
      <div className="host-line justify-between">
        <Link href="/admin/teams" className="studio-link">
          ← Все сессии
        </Link>
        {(lobby || live) && (
          <div className="host-line">
            <small className={g.displayOnline ? "text-success" : "text-muted"}>
              {g.displayOnline ? "Экран подключён" : "Экран не подключён"}
            </small>
            {lobby && screenLinks}
          </div>
        )}
      </div>
      <div className="studio-heading !mb-0">
        <div>
          <p className="studio-caption">{statuses[g.status]}</p>
          <h1>{g.name}</h1>
        </div>
        {lobby && (
          <div className="host-line">
            <button
              disabled={busy}
              className="btn"
              onClick={() => run("test", { enabled: !g.testing })}
            >
              {g.testing ? "Завершить проверку" : "Проверка кнопок"}
            </button>
            {g.testing && (
              <button
                disabled={busy}
                className="btn"
                onClick={() => run("clearTests")}
              >
                Сбросить проверку
              </button>
            )}
            <button
              disabled={busy}
              className="btn btn-primary"
              onClick={() => run("start")}
            >
              Начать игру
            </button>
          </div>
        )}
        {live && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => run(g.status === "paused" ? "resume" : "pause")}
          >
            {g.status === "paused" ? (
              <>
                <Play size={16} />
                Продолжить игру
              </>
            ) : (
              <>
                <Pause size={16} />
                Пауза
              </>
            )}
          </button>
        )}
      </div>
      {lobby && (
        <>
          <div className="host-line justify-between">
            <strong>
              Подключено команд · {g.teams.filter((t) => t.online).length} /{" "}
              {g.teams.length}
            </strong>
            <span className="text-muted">
              Каждой команде — свой QR-код. Нажмите на него для увеличения.
            </span>
          </div>
          {invites}
        </>
      )}
      {live && g.question && <Round {...props} />}
      {live && !g.question && (
        <div className="host-line">
          Квиз завершён.
          {g.quizIndex + 1 < g.quizzes.length ? (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run("next")}
            >
              Следующий квиз
            </button>
          ) : (
            " Добавьте квиз или завершите сессию."
          )}
        </div>
      )}
      {!lobby && <Scoreboard {...props} live={live} />}
      {(lobby || live) && <Playlist {...props} />}
      {live && (
        <details className="panel host-card">
          <summary>Ссылки и устройства команд</summary>
          <div className="host-line">{screenLinks}</div>
          {invites}
        </details>
      )}
      {(lobby || live) && (
        <div className="host-line justify-end">
          {" "}
          <button
            className="studio-link"
            disabled={busy}
            onClick={() =>
              confirm("Заменить ссылку игрового экрана?") &&
              run("rotate", { teamId: null })
            }
          >
            Заменить ссылку экрана
          </button>
          <button
            className="btn text-danger"
            disabled={busy}
            onClick={() =>
              confirm("Доступ команд будет закрыт. Продолжить?") &&
              run(lobby ? "cancel" : "finish")
            }
          >
            {lobby ? "Отменить сессию" : "Завершить сессию"}
          </button>
        </div>
      )}
    </div>
  );
}
