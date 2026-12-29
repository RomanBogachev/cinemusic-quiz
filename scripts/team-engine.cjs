"use strict";

const { randomUUID, randomBytes } = require("node:crypto");
const { z } = require("zod");

const id = z.string().min(1).max(128);
const name = z.string().trim().min(1);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const team = { name: name.max(60), color };
const quiz = { topicId: id, points: z.number().int().min(1).max(10000).default(1) };
const index = z.number().int().nonnegative();
const hostOps = {
  createTeam: team,
  editTeam: { teamId: id, ...team },
  archive: { teamId: id, archived: z.boolean() },
  deleteTeam: { teamId: id },
  adjust: {
    teamId: id,
    id,
    delta: z.number().int().min(-1000000).max(1000000).refine(Boolean),
    reason: name.max(200),
  },
  reset: { teamId: id, id },
  createSession: {
    name: name.max(120),
    teamIds: z.array(id).nonempty(),
    quizzes: z.array(z.object(quiz)).nonempty(),
    draft: z.boolean().optional(),
  },
};
const gameOps = {
  lobby: {},
  start: { intro: z.boolean().optional() },
  pause: {},
  resume: {},
  cancel: {},
  finish: {},
  test: { enabled: z.boolean() },
  clearTests: {},
  rotate: { teamId: id.nullable() },
  revoke: { teamId: id.nullable() },
  disconnect: { teamId: id.nullable() },
  addQuiz: quiz,
  moveQuiz: { index, to: index },
  price: { index, points: quiz.points },
  next: { confirm: z.boolean().optional() },
  skipQuiz: { confirm: z.boolean().optional() },
  open: {},
  close: {},
  correct: { teamId: id },
  wrong: { teamId: id },
  undo: { confirm: z.boolean().optional() },
  reveal: {},
  results: { mode: z.enum(["quiz", "session", "total"]).nullable() },
  media: {
    action: z.enum(["play", "pause", "stop", "seek", "mute", "unmute", "volume"]),
    volume: z.number().finite().min(0).max(1).optional(),
    position: z.number().finite().nonnegative().max(86400).optional(),
    duration: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(10)]).optional(),
  },
};
const command = z.discriminatedUnion("type", [
  ...Object.entries(hostOps).map(([type, shape]) => z.object({ type: z.literal(type), ...shape })),
  ...Object.entries(gameOps).map(([type, shape]) =>
    z.object({ type: z.literal(type), sessionId: id, version: index, ...shape }),
  ),
]);
const buzz = z.object({ type: z.literal("buzz"), roundId: id, id });
const finalStates = ["completed", "cancelled"];
const stale = "Состояние изменилось. Проверьте текущий вопрос.";
function invalid(message) {
  return Object.assign(new Error(message), { domain: true });
}
function check(value, message = stale) {
  if (!value) throw invalid(message);
}
function accessData() {
  return {
    secret: randomBytes(32).toString("base64url"),
    device: null,
    revoked: false,
    expiresAt: new Date(Date.now() + 24 * 3600000),
  };
}

async function changeScore(tx, data) {
  const event = await tx.scoreEvent.create({ data });
  if (event.delta)
    await tx.team.update({ where: { id: event.teamId }, data: { points: { increment: event.delta } } });
  return event;
}

async function manage(tx, adminId, c) {
  const { name, color, teamId, type } = c;
  if (type === "createTeam" || type === "editTeam") {
    check(
      !(await tx.team.findFirst({
        where: { name: { equals: name, mode: "insensitive" }, deleted: false, id: { not: teamId } },
      })),
      "Команда с таким названием уже есть",
    );
    if (type === "createTeam") {
      const row = await tx.team.create({ data: { name, color } });
      return { teamId: row.id };
    }
  }
  const row = await tx.team.findUnique({ where: { id: teamId, deleted: false } });
  check(row, "Команда недоступна");
  if (type === "adjust" || type === "reset") {
    if (!(await tx.scoreEvent.findUnique({ where: { requestId: c.id } }))) {
      await changeScore(tx, {
        teamId,
        adminId,
        type,
        requestId: c.id,
        delta: type === "reset" ? -row.points : c.delta,
        reason: type === "reset" ? "Сброс очков" : c.reason,
      });
    }
  } else {
    if (type === "deleteTeam" || c.archived) {
      check(
        !(await tx.teamAccess.findFirst({ where: { teamId, session: { status: { notIn: finalStates } } } })),
        "Сначала завершите сессии с этой командой",
      );
    }
    const data =
      type === "editTeam"
        ? { name, color }
        : type === "archive"
          ? { archived: c.archived }
          : { deleted: true, archived: true };
    await tx.team.update({ where: { id: teamId }, data });
  }
  return { teamId };
}

function publicQuestion(q) {
  const item = {
    id: q.id,
    mediaType: q.mediaType,
    title: q.mediaType === "text" ? q.title : null,
    answer: q.answer,
    mediaFilePath: ["image", "video"].includes(q.mediaType) ? q.mediaFilePath : "",
    videoStart: q.videoStart,
    videoEnd: q.videoEnd,
    videoMuted: q.videoMuted,
    videoUnmuteOnAnswer: q.videoUnmuteOnAnswer,
  };
  if (q.mediaType === "audio") {
    for (const [field, length] of Object.entries({
      audioOnePath: 1,
      audioThreePath: 3,
      audioFivePath: 5,
      audioTenPath: 10,
    })) {
      const url = q[field];
      item[field] =
        url && url !== q.mediaFilePath && /^\/uploads\/audio\/[\w.-]+\.mp3$/.test(url)
          ? url
          : "/api/audio/play/" + q.id + "?seconds=" + length;
    }
  }
  return item;
}

async function addQuiz(tx, sessionId, { topicId, points }) {
  const topic = await tx.topicCard.findUnique({
    where: { id: topicId, published: true },
    include: {
      quizType: true,
      questions: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] },
    },
  });
  check(topic?.questions.length, "Выберите опубликованный квиз с вопросами");
  const questions = topic.questions.map(publicQuestion);
  const quiz = await tx.gameQuiz.create({ data: { sessionId, topicId, questions }, select: { id: true } });
  return {
    id: quiz.id,
    topicId,
    title: topic.title,
    coverImage: topic.coverImage,
    category: topic.quizType.type,
    points,
    count: questions.length,
  };
}

async function createSession(tx, adminId, c) {
  const teams = await tx.team.findMany({ where: { id: { in: c.teamIds }, archived: false, deleted: false } });
  check(teams.length === c.teamIds.length, "Выберите разные активные команды");
  const state = {
    quizzes: [],
    quizIndex: -1,
    questionIndex: -1,
    question: null,
    testing: false,
    tests: {},
    phase: "waiting",
    roundId: randomUUID(),
    results: null,
    media: null,
    decision: null,
  };
  const game = await tx.gameSession.create({
    data: { name: c.name, status: c.draft ? "draft" : "lobby", state, createdBy: adminId },
  });
  const sessionId = game.id;
  await tx.teamAccess.createMany({
    data: [
      ...teams.map((t) => ({ sessionId, teamId: t.id, name: t.name, color: t.color, ...accessData() })),
      { sessionId, teamId: null, name: "Игровой экран", color: "#ffffff", ...accessData() },
    ],
  });
  for (const quiz of c.quizzes) state.quizzes.push(await addQuiz(tx, sessionId, quiz));
  await tx.gameSession.update({ where: { id: sessionId }, data: { state } });
  return { sessionId };
}

function mediaState(q, old, c, at = Date.now()) {
  check(["video", "audio"].includes(q.mediaType));
  const duration = c.duration ?? old?.duration ?? 5;
  const muted = c.action === "mute" || (c.action !== "unmute" && (old?.muted ?? q.videoMuted ?? false));
  const volume = c.volume ?? old?.volume ?? 1;
  let position = old?.position ?? 0;
  if (old?.action === "play") position += Math.max(0, at - old.at) / 1000;
  const length = q.mediaType === "audio" ? duration : (q.videoEnd ?? Infinity) - (q.videoStart ?? 0);
  // Gain changes update the clock but never issue another play command.
  if (old && ["mute", "unmute", "volume"].includes(c.action)) {
    return { ...old, muted, volume, position: Math.min(position, length), at };
  }
  let action = old?.action ?? "stop";
  if (position >= length) {
    action = "stop";
    position = 0;
  }
  if (["play", "pause", "stop"].includes(c.action)) action = c.action;
  if (old?.duration !== duration) position = 0;
  if (c.action === "seek" && action === "stop") action = "pause";
  return {
    id: randomUUID(),
    action,
    duration,
    position: c.action === "stop" ? 0 : Math.min(c.position ?? position, length),
    muted,
    volume,
    at,
  };
}

async function advance(tx, game, c) {
  const s = game.state;
  if (s.question) {
    if (c.type === "next" && s.phase !== "revealed") {
      const queue = await attempts(tx, s.roundId);
      check(
        s.phase === "closed" && queue.some((r) => r.status === "correct"),
        "Сначала проверьте ответ или покажите правильный ответ",
      );
    }
    await tx.gameRound.update({ where: { id: s.roundId }, data: { status: "completed" } });
  }
  const entering = s.phase === "intro" && c.type === "next";
  const end = !entering && (!s.question || c.type === "skipQuiz" || s.questionIndex + 1 >= s.quizzes[s.quizIndex].count);
  if (end && s.quizIndex + 1 === s.quizzes.length) {
    check(s.question, "Добавьте следующий квиз или завершите сессию");
    Object.assign(s, { phase: "completed", question: null, media: null, decision: null, results: "session" });
    return;
  }
  if (end) s.quizIndex++;
  if (end && s.intro) {
    Object.assign(s, {
      phase: "intro", roundId: randomUUID(), questionIndex: -1, question: null,
      media: null, decision: null, results: null, testing: false,
    });
    return;
  }
  s.questionIndex = end ? 0 : s.questionIndex + 1;
  const quizId = s.quizzes[s.quizIndex].id;
  const quiz = await tx.gameQuiz.findUniqueOrThrow({ where: { id: quizId } });
  const round = await tx.gameRound.create({ data: { quizId, position: s.questionIndex, status: "open" } });
  Object.assign(s, {
    roundId: round.id,
    question: quiz.questions[s.questionIndex],
    media: null,
    phase: "open",
    decision: null,
    results: null,
    testing: false,
  });
}

async function attempts(tx, roundId) {
  return tx.buzzEvent.findMany({
    where: { roundId },
    orderBy: { position: "asc" },
    select: {
      id: true,
      receivedAt: true,
      position: true,
      status: true,
      access: { select: { teamId: true } },
    },
  });
}

async function judge(tx, game, adminId, c) {
  const s = game.state;
  const rows = await attempts(tx, s.roundId);
  const pending = rows.filter((r) => r.status === "pending");
  const count = await tx.teamAccess.count({ where: { sessionId: game.id, teamId: { not: null } } });
  if (c.type === "open") {
    check(
      ["closed", "waiting"].includes(s.phase) &&
        !rows.some((r) => r.status === "correct") &&
        (pending.length || rows.length < count),
    );
    s.phase = pending.length ? "answering" : "open";
    return;
  }
  const base = {
    sessionId: game.id,
    roundId: s.roundId,
    topicId: s.quizzes[s.quizIndex].topicId,
    adminId,
    type: c.type,
  };
  if (c.type === "undo") {
    check(s.decision && (s.phase !== "revealed" || c.confirm), "Подтвердите отмену решения");
    const { scoreId, buzzId } = s.decision;
    const event = await tx.scoreEvent.findUniqueOrThrow({ where: { id: scoreId } });
    await changeScore(tx, {
      ...base,
      teamId: event.teamId,
      delta: -event.delta,
      reason: "Отмена решения",
      reversalOf: scoreId,
    });
    await tx.buzzEvent.update({
      where: { id: buzzId },
      data: { status: s.phase === "revealed" ? "cancelled" : "pending" },
    });
    if (s.phase !== "revealed") s.phase = "answering";
    s.decision = null;
    return;
  }
  const current = pending[0];
  check(s.phase === "answering" && current?.access.teamId === c.teamId, "Команда не отвечает на этот вопрос");
  const correct = c.type === "correct";
  const delta = correct ? s.quizzes[s.quizIndex].points : 0;
  await tx.buzzEvent.update({ where: { id: current.id }, data: { status: c.type } });
  const score = await changeScore(tx, {
    ...base,
    teamId: c.teamId,
    delta,
    reason: correct ? "Правильный ответ" : "Неправильный ответ",
  });
  s.decision = { scoreId: score.id, buzzId: current.id };
  s.phase =
    correct || (rows.length === count && pending.length === 1)
      ? "closed"
      : pending.length > 1
        ? "answering"
        : "open";
}

function pauseMedia(s) {
  if (s.media?.action === "play") {
    s.media = mediaState(s.question, s.media, { action: "pause", position: s.media.checkpoint });
  }
}

async function control(tx, game, adminId, c) {
  const s = game.state;
  const status = game.status;
  check(!finalStates.includes(status) && c.version === game.version);
  switch (c.type) {
    case "lobby":
      check(status === "draft");
      game.status = "lobby";
      return;
    case "test":
    case "clearTests":
      check(status === "lobby");
      if (c.type === "test") s.testing = c.enabled;
      else s.tests = {};
      s.roundId = randomUUID();
      return;
    case "rotate":
    case "revoke":
    case "disconnect": {
      const data = c.type === "revoke" ? { revoked: true, device: null } : accessData();
      const result = await tx.teamAccess.updateMany({
        where: { sessionId: game.id, teamId: c.teamId },
        data,
      });
      check(result.count === 1);
      return;
    }
    case "start":
      check(status === "lobby");
      s.intro = c.intro === true;
      game.status = "active";
      return advance(tx, game, c);
    case "pause":
      check(status === "active");
      pauseMedia(s);
      game.status = "paused";
      return;
    case "resume":
      check(status === "paused");
      game.status = "active";
      return;
    case "finish":
    case "cancel":
      game.status = c.type === "finish" ? "completed" : "cancelled";
      if (s.question) await tx.gameRound.update({ where: { id: s.roundId }, data: { status: "completed" } });
      Object.assign(s, {
        testing: false,
        results: "session",
        phase: "completed",
        media: null,
        question: null,
        decision: null,
      });
      await tx.teamAccess.updateMany({
        where: { sessionId: game.id },
        data: { revoked: true, device: null },
      });
      return;
    case "addQuiz":
      s.quizzes.push(await addQuiz(tx, game.id, c));
      return;
    case "price":
      check(c.index > s.quizIndex && s.quizzes[c.index]);
      s.quizzes[c.index].points = c.points;
      return;
    case "moveQuiz":
      check(c.index > s.quizIndex && c.to > s.quizIndex && s.quizzes[c.index] && s.quizzes[c.to]);
      s.quizzes.splice(c.to, 0, ...s.quizzes.splice(c.index, 1));
      return;
    case "results":
      check(["active", "paused"].includes(status));
      if (c.mode) pauseMedia(s);
      s.results = c.mode;
      return;
  }
  check(!s.results || (s.phase === "completed" && c.type === "next"), "Сначала вернитесь к вопросу");
  if (c.type === "media") {
    check(status === "active" && s.question);
    const q = s.question;
    const locked =
      q.mediaType === "video" && q.videoMuted && !(q.videoUnmuteOnAnswer && s.phase === "revealed");
    check(!locked || c.action !== "unmute", "Звук отключён в настройках вопроса");
    s.media = mediaState(q, s.media, c);
    return;
  }
  check(status === "active");
  if (c.type === "skipQuiz") check(c.confirm, "Подтвердите завершение квиза");
  if (c.type === "next" || c.type === "skipQuiz") return advance(tx, game, c);
  check(s.question);
  if (c.type === "close") {
    check(["open", "answering"].includes(s.phase));
    s.phase = "closed";
  } else if (c.type === "reveal") {
    check(s.phase !== "revealed");
    s.phase = "revealed";
    if (s.question.mediaType === "video" && s.question.videoMuted && s.question.videoUnmuteOnAnswer) {
      s.media = { ...mediaState(s.question, null, { action: "play", volume: s.media?.volume }), muted: false };
    }
  } else {
    await judge(tx, game, adminId, c);
  }
  await tx.gameRound.update({ where: { id: s.roundId }, data: { status: s.phase } });
}

// Sessions saved by rc.1 may still be waiting for the old manual opening action.
function currentPhase(state) {
  return state.question && state.phase === "waiting" ? "open" : state.phase;
}

// Every writer on a session takes the same row lock; the socket layer provides
// FIFO ordering. Buzzer traffic does not invalidate the host's control version.
async function lock(tx, sessionId) {
  const [game] =
    await tx.$queryRaw`SELECT id, status, version, state FROM "GameSession" WHERE id = ${sessionId} FOR UPDATE`;
  check(game, "Сессия не найдена");
  game.state.phase = currentPhase(game.state);
  return game;
}

async function runBuzzBatch(db, batch) {
  if (!batch.length) return [];
  const sessionId = batch[0].actor.sessionId;
  check(typeof sessionId === "string");
  return db.$transaction(async (tx) => {
    const { state: s, status } = await lock(tx, sessionId);
    const testing = status === "lobby" && s.testing;
    const members = await tx.teamAccess.findMany({
      where: { sessionId, teamId: { not: null }, revoked: false, expiresAt: { gt: new Date() } },
      select: { id: true, teamId: true, device: true, secret: true },
    });
    const byTeam = new Map(members.map((m) => [m.teamId, m]));
    const queue = await tx.buzzEvent.findMany({
      where: { roundId: s.roundId },
      select: { accessId: true, position: true },
    });
    const positions = new Map(queue.map((r) => [r.accessId, r.position]));
    // Do not let a reused ID from a previous round abort the rest of the batch.
    const clientIds = batch.map((j) => j.cmd?.id).filter((v) => typeof v === "string");
    const previous = await tx.buzzEvent.findMany({
      where: {
        accessId: { in: members.map((m) => m.id) },
        clientId: { in: clientIds },
        roundId: { not: s.roundId },
      },
      select: { clientId: true, accessId: true },
    });
    const rows = [];
    const results = batch.map(({ actor, cmd }) => {
      const member = byTeam.get(actor.teamId);
      if (
        actor.role !== "team" ||
        sessionId !== actor.sessionId ||
        !member?.device ||
        member.device !== actor.device ||
        (actor.secret && actor.secret !== member.secret) ||
        !buzz.safeParse(cmd).success ||
        (cmd.sessionId && cmd.sessionId !== sessionId) ||
        (cmd.teamId && cmd.teamId !== actor.teamId)
      )
        return invalid("Нет доступа к кнопке");
      if (cmd.roundId !== s.roundId) return invalid("Этот вопрос уже сменился");
      if (previous.some((p) => p.clientId === cmd.id && p.accessId === member.id))
        return invalid("Событие другого вопроса");
      if (s.results) return invalid("Приём ответов закрыт");
      if (testing) {
        s.tests[actor.teamId] = (s.tests[actor.teamId] ?? 0) + 1;
        return { sessionId, position: s.tests[actor.teamId] };
      }
      if (positions.has(member.id) && s.question) return { sessionId, position: positions.get(member.id) };
      if (status !== "active" || !["open", "answering"].includes(s.phase))
        return invalid("Приём ответов закрыт");
      const position = positions.size + 1;
      positions.set(member.id, position);
      rows.push({
        roundId: s.roundId,
        accessId: member.id,
        deviceId: member.device,
        clientId: cmd.id,
        receivedAt: new Date(actor.receivedAt ?? Date.now()),
        position,
      });
      return { sessionId, position };
    });
    if (rows.length) {
      await tx.buzzEvent.createMany({ data: rows });
      if (s.phase === "open") {
        s.phase = "answering";
        await tx.gameRound.update({ where: { id: s.roundId }, data: { status: s.phase } });
      } else return results;
    }
    if (rows.length || testing)
      await tx.gameSession.update({ where: { id: sessionId }, data: { state: s }, select: { id: true } });
    return results;
  });
}

async function run(db, actor, cmd) {
  if (cmd?.type === "buzz") {
    const [result] = await runBuzzBatch(db, [{ actor, cmd }]);
    if (result instanceof Error) throw result;
    return result;
  }
  check(actor.role === "host" && actor.adminId, "Требуются права ведущего");
  const parsed = command.safeParse(cmd);
  check(parsed.success, "Проверьте параметры команды");
  const c = parsed.data;
  return db.$transaction(async (tx) => {
    if (c.type === "createSession") return createSession(tx, actor.adminId, c);
    if (!c.sessionId) return manage(tx, actor.adminId, c);
    check(!actor.sessionId || actor.sessionId === c.sessionId);
    const game = await lock(tx, c.sessionId);
    await control(tx, game, actor.adminId, c);
    await tx.gameSession.update({
      where: { id: game.id },
      data: { state: game.state, status: game.status, version: { increment: 1 } },
    });
    return { sessionId: game.id };
  });
}

async function topics(db) {
  const rows = await db.topicCard.findMany({
    where: { published: true, questions: { some: {} } },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      quizType: { select: { type: true } },
      _count: { select: { questions: true } },
    },
  });
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.quizType.type,
    count: t._count.questions,
  }));
}

async function snapshot(db, sessionId) {
  return db.$transaction(
    async (tx) => {
      const game = await tx.gameSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: {
          access: {
            where: { teamId: { not: null } },
            orderBy: { name: "asc" },
            select: { teamId: true, name: true, color: true, team: { select: { points: true } } },
          },
        },
      });
      const { decision, ...s } = game.state;
      s.phase = currentPhase(s);
      const queue = s.question ? await attempts(tx, s.roundId) : [];
      const scores = await tx.scoreEvent.findMany({
        where: { sessionId },
        select: { id: true, teamId: true, delta: true, round: { select: { quizId: true } } },
      });
      const teams = game.access.map((t) => {
        const own = scores.filter((r) => r.teamId === t.teamId);
        const quiz = own.filter((r) => r.round?.quizId === s.quizzes[s.quizIndex]?.id);
        return {
          id: t.teamId,
          name: t.name,
          color: t.color,
          points: t.team.points,
          sessionPoints: own.reduce((n, r) => n + r.delta, 0),
          quizPoints: quiz.reduce((n, r) => n + r.delta, 0),
        };
      });
      const current = s.phase === "answering" && queue.find((r) => r.status === "pending");
      const winner = queue.some((r) => r.status === "correct");
      const awardedPoints = winner ? scores.find((e) => e.id === decision?.scoreId)?.delta ?? 0 : 0;
      return {
        ...s,
        id: game.id,
        status: game.status,
        name: game.name,
        version: game.version,
        teams,
        currentTeamId: current ? current.access.teamId : null,
        wrongTeamId: queue.find((r) => r.id === decision?.buzzId && r.status === "wrong")?.access.teamId ?? null,
        canUndo: Boolean(decision),
        awardedPoints,
        topics: await topics(tx),
        queue: queue.map((r) => ({
          teamId: r.access.teamId,
          position: r.position,
          delay: Math.max(0, r.receivedAt - queue[0].receivedAt),
          status: (winner || s.phase === "revealed") && r.status === "pending" ? "blocked" : r.status,
        })),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

async function catalog(db) {
  const [rows, sessions, history, available] = await db.$transaction(
    async (tx) => [
      await tx.team.findMany({
        where: { deleted: false },
        orderBy: [{ points: "desc" }, { name: "asc" }],
        include: {
          access: {
            select: {
              session: { select: { quizzes: { where: { rounds: { some: {} } }, select: { id: true } } } },
              buzzes: { select: { status: true } },
            },
          },
        },
      }),
      await tx.gameSession.findMany({
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, status: true, createdAt: true },
      }),
      await tx.scoreEvent.findMany({ orderBy: { createdAt: "desc" } }),
      await topics(tx),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  const teams = rows.map(({ access, ...team }) => {
    const buzzes = access.flatMap((a) => a.buzzes);
    return {
      ...team,
      correct: buzzes.filter((r) => r.status === "correct").length,
      wrong: buzzes.filter((r) => r.status === "wrong").length,
      attempts: buzzes.length,
      sessions: access.filter((a) => a.session.quizzes.length).length,
      quizzes: access.reduce((sum, a) => sum + a.session.quizzes.length, 0),
    };
  });
  return { teams, sessions, history, topics: available };
}

// Save progress without invalidating the host version or changing playback intent.
async function rememberPosition(db, sessionId, roundId, mediaId, position) {
  if (!Number.isFinite(position) || position < 0 || position > 86400) return;
  await db.$transaction(async (tx) => {
    const { state: s, status } = await lock(tx, sessionId);
    if (status !== "active" || s.roundId !== roundId || !s.media || s.media.id !== mediaId) return;
    if (s.media.action !== "play" || s.media.checkpoint === position) return;
    const q = s.question;
    const limit = q.mediaType === "audio" ? s.media.duration : (q.videoEnd ?? Infinity) - (q.videoStart ?? 0);
    s.media.checkpoint = Math.min(position, limit);
    await tx.gameSession.update({ where: { id: sessionId }, data: { state: s } });
  });
}

module.exports = { rememberPosition, run, runBuzzBatch, catalog, snapshot, mediaState, publicQuestion };
