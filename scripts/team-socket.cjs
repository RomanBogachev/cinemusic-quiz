const { WebSocketServer } = require("ws");
const { createHash } = require("node:crypto");
const { z } = require("zod");
const { gameConfigured, accessToken, validAccess, parseSessionToken } = require("../lib/session.cjs");
const { run, runBuzzBatch, snapshot, catalog, rememberPosition } = require("./team-engine.cjs");

const key = z.string().regex(/^[\w-]{1,128}$/);
const hello = z.discriminatedUnion("role", [
  z.object({ role: z.literal("host"), sessionId: key.or(z.literal("")) }),
  z.object({ role: z.literal("team"), token: z.string().max(256), device: key.min(32) }),
  z.object({
    role: z.literal("display"),
    token: z.string().max(256),
    device: key.optional(),
    resume: z.boolean().optional(),
  }),
]);
const seconds = z.number().finite().min(0).max(86400);
const telemetry = z
  .object({
    type: z.literal("displayStatus"),
    version: z.number().int().nonnegative(),
    status: z
      .object({
        active: z.boolean(),
        fullscreen: z.boolean(),
        wakeLock: z.boolean(),
        playback: z.enum(["idle", "ready", "playing", "paused", "ended", "blocked", "loading", "error"]),
        position: seconds,
        duration: seconds,
        muted: z.boolean(),
        volume: z.number().min(0).max(1),
        error: z.string().max(160).optional(),
        mediaId: key.nullable(),
        roundId: key.nullable(),
      })
      .strict(),
  })
  .strict();
const command = z.object({ type: key, id: key }).passthrough();
const finished = (s) => ["completed", "cancelled"].includes(s);
const allowed = (a) => a && !a.revoked && a.expiresAt > new Date();

function send(ws, payload) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 1048576) return ws.terminate();
  ws.send(JSON.stringify(payload));
}
function deny(ws, error = "Нет доступа. Запросите новую ссылку у ведущего.") {
  send(ws, { type: "denied", error });
  ws.close(4003);
}
async function host(db, ws) {
  const session = parseSessionToken(ws.cookie);
  if (!session) return false;
  const admin = await db.adminUser.findUnique({ where: { id: session.userId }, select: { isActive: true } });
  return admin?.isActive && session.userId;
}
async function join(db, ws, msg) {
  if (!gameConfigured()) return deny(ws, "Администратору нужно настроить секрет сессии на сервере.");
  const parsed = hello.safeParse(msg);
  if (!parsed.success) return deny(ws);
  const { role, token, device, sessionId } = parsed.data;
  if (role === "host") {
    const adminId = await host(db, ws);
    if (!adminId) return deny(ws, "Войдите в административную панель.");
    if (sessionId && !(await db.gameSession.count({ where: { id: sessionId } })))
      return deny(ws, "Сессия не найдена");
    return { role, adminId, sessionId };
  }
  const access = await db.teamAccess.findUnique({
    where: { id: token.split(".")[0] },
    include: { session: { select: { status: true } } },
  });
  if (
    !validAccess(access, token) ||
    finished(access.session.status) ||
    Boolean(access.teamId) !== (role === "team")
  )
    return deny(ws);
  const identity = {
    role,
    sessionId: access.sessionId,
    teamId: access.teamId,
    token,
    secret: access.secret,
    accessId: access.id,
    expiresAt: access.expiresAt,
    device,
    resume: parsed.data.resume,
  };
  if (role === "team") {
    identity.device = createHash("sha256").update(device).digest("hex");
    const result = await db.teamAccess.updateMany({
      where: {
        id: access.id,
        secret: access.secret,
        revoked: false,
        OR: [{ device: null }, { device: identity.device }],
      },
      data: { device: identity.device },
    });
    if (!result.count) return deny(ws, "У команды уже есть устройство. Попросите ведущего заменить его.");
  }
  return identity;
}

// Public projections use allowlists. No question metadata, source audio or invitation URLs.
function project(state, actor) {
  const {
    name,
    status,
    testing,
    roundId,
    phase,
    currentTeamId,
    teams,
    queue,
    question: q,
    media,
    results,
    questionIndex,
  } = state;
  const base = { name, status, testing, roundId, phase, serverTime: Date.now() };
  const clean = ({ id, name, color, points, quizPoints, sessionPoints }) => ({
    id,
    name,
    color,
    points,
    quizPoints,
    sessionPoints,
  });
  if (actor.role === "team") {
    const id = actor.teamId;
    const buzz = queue.find((b) => b.teamId === id);
    return {
      ...base,
      team: clean(teams.find((t) => t.id === id)),
      results: Boolean(results),
      testCount: state.tests?.[id] || 0,
      buzz: buzz
        ? {
            position: buzz.position,
            status: buzz.status,
            awardedPoints: buzz.status === "correct" ? state.awardedPoints : 0,
          }
        : null,
      isCurrent: currentTeamId === id,
    };
  }
  const quiz = state.quizzes[state.quizIndex];
  const question = q
    ? {
        id: q.id,
        mediaType: q.mediaType,
        title: q.mediaType === "text" ? q.title : null,
        mediaFilePath: q.mediaType === "audio" ? "" : q.mediaFilePath,
        videoStart: q.videoStart,
        videoEnd: q.videoEnd,
        videoMuted: q.videoMuted,
        videoUnmuteOnAnswer: q.videoUnmuteOnAnswer,
        ...(phase === "revealed" ? { answer: q.answer } : {}),
      }
    : null;
  if (question?.mediaType === "audio") {
    for (const field of ["audioOnePath", "audioThreePath", "audioFivePath", "audioTenPath"]) {
      question[field] = q[field] !== q.mediaFilePath ? q[field] : null;
    }
  }
  return {
    ...base,
    question,
    version: state.version,
    teams: teams.map((t) => ({ ...clean(t), online: !!t.online })),
    winnerTeamId: queue.find((b) => b.status === "correct")?.teamId ?? null,
    wrongTeamId: phase === "revealed" ? null : (state.wrongTeamId ?? null),
    awardedPoints: state.awardedPoints ?? 0,
    currentTeamId,
    questionIndex,
    results,
    media,
    quiz: quiz
      ? { title: quiz.title, count: quiz.count, points: quiz.points, coverImage: quiz.coverImage }
      : null,
  };
}

function attach(db) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false });
  const peers = (id) => [...wss.clients].filter((w) => w.actor?.sessionId === id && w.readyState === 1);
  const active = new Map();
  let closing = false;
  // Only checkpoint the acknowledged position. A display never issues game commands.
  const checkpoints = new Set();
  function checkpoint(ws, force = false) {
    const report = ws.report;
    if (
      !report?.mediaId ||
      !report.roundId ||
      !report.active ||
      !["playing", "paused", "ended"].includes(report.playback)
    )
      return;
    if (!force && Date.now() - (ws.savedAt || 0) < 5000) return;
    if (ws.savedMedia === report.mediaId && ws.savedPosition === report.position) return;
    ws.savedAt = Date.now();
    ws.savedMedia = report.mediaId;
    ws.savedPosition = report.position;
    const pending = rememberPosition(db, ws.actor.sessionId, report.roundId, report.mediaId, report.position)
      .catch((e) => console.warn("display checkpoint failed", e.code || e.name))
      .finally(() => checkpoints.delete(pending));
    checkpoints.add(pending);
    return pending;
  }
  function reportDisplay(ws, cmd) {
    const parsed = telemetry.safeParse(cmd);
    if (!parsed.success) return deny(ws);
    const { version, status } = parsed.data;
    const sent = ws.sent;
    if (
      !sent ||
      version !== sent.version ||
      status.mediaId !== sent.mediaId ||
      status.roundId !== sent.roundId
    )
      return;
    if (ws.actor.expiresAt <= new Date()) return deny(ws);
    ws.report = status;
    checkpoint(ws);
    for (const w of peers(ws.actor.sessionId)) {
      if (w.actor.role === "host") send(w, { type: "telemetry", version, status });
    }
  }
  function distribute(id, { state, access }) {
    const list = peers(id);
    const online = new Set();
    for (const w of list) {
      if (w.actor.role !== "team") continue;
      const row = access.find((r) => r.id === w.actor.accessId);
      if (validAccess(row, w.actor.token) && row.device === w.actor.device) online.add(w.actor.teamId);
    }
    const displayState = { ...state, teams: state.teams.map((t) => ({ ...t, online: online.has(t.id) })) };
    for (const w of list) {
      const a = w.actor;
      if (a.role === "host") continue;
      const row = access.find((r) => r.id === a.accessId);
      if (finished(state.status)) {
        send(w, { type: "state", state: project(state, a) });
        w.close(4000);
      } else if (!validAccess(row, a.token) || (a.teamId && row.device !== a.device)) deny(w);
      else if (a.role === "display") {
        const sent = {
          version: state.version,
          roundId: state.roundId ?? null,
          mediaId: state.media?.id ?? null,
        };
        if (w.report && (sent.roundId !== w.report.roundId || sent.mediaId !== w.report.mediaId))
          w.report = null;
        send(w, { type: "state", state: { ...project(displayState, a), fresh: !w.sent } });
        w.sent = sent;
      } else send(w, { type: "state", state: project(state, a) });
    }
    for (const w of list.filter((w) => w.actor.role === "host")) {
      const info = (teamId) => {
        const row = access.find((r) => r.teamId === teamId);
        const live = list.find((p) => p.readyState === 1 && p.actor.teamId === teamId);
        const url =
          allowed(row) && !finished(state.status)
            ? w.origin + (teamId ? "/buzzer#" : "/display#") + accessToken(row)
            : "";
        return {
          url,
          online: !!live,
          rtt: live?.rtt ?? null,
          device: !!row?.device,
          expiresAt: row?.expiresAt,
        };
      };
      const display = info(null);
      const screen = list.find((p) => p.actor.role === "display" && p.readyState === 1);
      const projection = project(state, { role: "display" });
      if (display.online) w.displaySeen = true;
      send(w, {
        type: "state",
        state: {
          ...state,
          serverTime: Date.now(),
          displayUrl: display.url,
          displayOnline: display.online,
          displaySeen: !!w.displaySeen,
          displayRtt: display.rtt,
          displayStatus: screen?.report || null,
          quiz: projection.quiz,
          winnerTeamId: projection.winnerTeamId,
          teams: state.teams.map((t) => ({ ...t, ...info(t.id) })),
        },
      });
    }
  }

  // Coalesce bursts. Drop reads overtaken by a newer committed write.
  function refresh(id) {
    if (closing || !peers(id).length) return;
    if (active.has(id)) {
      active.set(id, true);
      return;
    }
    active.set(id, false);
    (async () => {
      try {
        if (!id) {
          const state = await catalog(db);
          if (!active.get(id)) for (const w of peers(id)) send(w, { type: "state", state });
        } else {
          const [state, access] = await Promise.all([
            snapshot(db, id),
            db.teamAccess.findMany({ where: { sessionId: id } }),
          ]);
          if (!active.get(id)) distribute(id, { state, access });
        }
      } catch (e) {
        console.warn("team sync failed", e.code || e.name);
        for (const w of peers(id)) w.close(1011);
      } finally {
        const again = active.get(id);
        active.delete(id);
        if (again) refresh(id);
      }
    })();
  }
  function ack(job, result) {
    const failure = result instanceof Error;
    if (failure && !result.domain) console.warn("team command failed", result.code || result.name);
    send(job.ws, {
      type: "ack",
      id: job.cmd.id,
      ...(failure
        ? { error: result.domain ? result.message : "Ошибка сервера. Проверьте состояние игры." }
        : { result }),
      elapsed: performance.now() - job.start,
    });
  }
  // Enqueue synchronously before any authorization I/O. Only consecutive
  // presses for one room can share a transaction; never cross a host action.
  const jobs = [];
  let busy = false;
  async function drain() {
    if (busy) return;
    busy = true;
    try {
      while (jobs.length) {
        const first = jobs.shift();
        const group = [first];
        const { ws, cmd, actor } = first;
        try {
          if (!actor) {
            if (ws.readyState !== 1) continue;
            const identity = await join(db, ws, cmd);
            if (!identity || ws.readyState !== 1) continue;
            if (identity.role === "display") {
              const old = peers(identity.sessionId).find((p) => p.actor.role === "display");
              if (old) {
                // A background retry must never displace a newly opened window.
                if (identity.resume && identity.device !== old.actor.device) {
                  deny(ws, "Другой игровой экран уже подключён.");
                  continue;
                }
                deny(old, "Игровой экран открыт на другом устройстве.");
                await checkpoint(old, true);
              }
            }
            ws.actor = identity;
            refresh(identity.sessionId);
          } else if (actor.role === "team") {
            while (jobs[0]?.actor?.role === "team" && jobs[0].actor.sessionId === actor.sessionId)
              group.push(jobs.shift());
            const out = await runBuzzBatch(db, group);
            group.forEach((job, i) => ack(job, out[i]));
            refresh(actor.sessionId);
          } else {
            if (!(await host(db, ws))) {
              deny(ws);
              continue;
            }
            if (cmd.type === "reconnectDisplay") {
              const screen = peers(actor.sessionId).find((p) => p.actor.role === "display");
              if (!screen || screen.sent?.version !== cmd.version) {
                ack(
                  first,
                  Object.assign(new Error("Проверьте подключение игрового экрана."), { domain: true }),
                );
              } else {
                checkpoint(screen, true);
                screen.close(4010);
                ack(first, {});
              }
              refresh(actor.sessionId);
              continue;
            }
            // Capture the last observed playhead before hiding the question.
            if (cmd.type === "pause" || (cmd.type === "results" && cmd.mode)) {
              const screen = peers(actor.sessionId).find((p) => p.actor.role === "display");
              if (screen?.sent?.version === cmd.version) await checkpoint(screen, true);
            }
            const result = await run(db, actor, cmd);
            ack(first, result);
            if (actor.sessionId) refresh(actor.sessionId);
            else
              for (const id of new Set([...wss.clients].map((w) => w.actor?.sessionId).filter(Boolean)))
                refresh(id);
            refresh("");
          }
        } catch (e) {
          if (!actor) ws.close(1011);
          else {
            group.forEach((j) => ack(j, e));
            refresh(actor.sessionId);
          }
        }
      }
    } finally {
      busy = false;
    }
  }
  wss.on("connection", (ws, req) => {
    ws.origin = req.headers.origin;
    ws.cookie = req.headers.cookie?.match(/(?:^|;\s*)quiz_admin_session=([^;]+)/)?.[1];
    let count = 0,
      since = Date.now(),
      joining = false;
    const timeout = setTimeout(() => {
      if (!ws.actor) ws.terminate();
    }, 8000);
    ws.on("error", () => ws.terminate());
    ws.on("close", () => {
      clearTimeout(timeout);
      if (
        !closing &&
        ws.actor?.role === "display" &&
        !peers(ws.actor.sessionId).some((p) => p.actor.role === "display")
      )
        checkpoint(ws, true);
      if (ws.actor?.sessionId) refresh(ws.actor.sessionId);
    });
    ws.pongAt = Date.now();
    ws.on("pong", () => {
      ws.pongAt = Date.now();
      ws.rtt = Math.max(0, ws.pongAt - ws.pingAt);
    });
    ws.on("message", (data, binary) => {
      if (closing || ws.readyState !== 1) return;
      const now = Date.now();
      if (now - since >= 1000) {
        count = 0;
        since = now;
      }
      if (binary || ++count > (ws.actor?.role === "host" ? 48 : 16) || jobs.length > 1000)
        return ws.close(1008);
      let cmd;
      try {
        cmd = JSON.parse(data.toString());
      } catch {
        return ws.close(1007);
      }
      if (!ws.actor) {
        if (joining) return ws.close(1008);
        joining = true;
        jobs.push({ ws, cmd });
      } else {
        if (cmd?.type === "ping" && Number.isFinite(cmd.at)) return send(ws, { type: "pong", at: cmd.at });
        const a = ws.actor;
        if (a.role === "display" && cmd?.type === "displayStatus") return reportDisplay(ws, cmd);
        if (
          !command.safeParse(cmd).success ||
          a.role === "display" ||
          (a.role === "team" && cmd.type !== "buzz") ||
          (a.role === "host" && (cmd.type === "buzz" || (cmd.sessionId || "") !== a.sessionId))
        )
          return deny(ws);
        jobs.push({ ws, cmd, actor: { ...a, receivedAt: now }, start: performance.now() });
      }
      setImmediate(drain);
    });
  });
  const heartbeat = setInterval(() => {
    const ids = new Set();
    for (const ws of wss.clients) {
      if (Date.now() - ws.pongAt > 15000) {
        ws.terminate();
        continue;
      }
      ws.pingAt = Date.now();
      ws.ping();
      if (ws.actor?.role === "host")
        host(db, ws)
          .then((ok) => {
            if (!ok) deny(ws);
          })
          .catch(() => ws.close(1011));
      if (ws.actor?.sessionId) ids.add(ws.actor.sessionId);
    }
    for (const id of ids) refresh(id);
  }, 5000);
  return {
    upgrade(req, socket, head) {
      const scheme = req.headers["x-forwarded-proto"] || (req.socket.encrypted ? "https" : "http");
      const expected = process.env.TEAM_ORIGIN || scheme + "://" + req.headers.host;
      if (closing || !req.headers.origin || req.headers.origin !== expected || wss.clients.size >= 512)
        return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    },
    async close() {
      closing = true;
      clearInterval(heartbeat);
      for (const ws of wss.clients) {
        if (ws.actor?.role === "display") checkpoint(ws, true);
        ws.close(1001);
      }
      wss.close();
      // Keep Prisma alive until pending commits and snapshot reads settle.
      while (busy || jobs.length || active.size || checkpoints.size)
        await new Promise((resolve) => setTimeout(resolve, 10));
    },
  };
}
module.exports = { attach, project };
