// Run only against an isolated, migrated local QA schema.
const assert = require("node:assert/strict");
const http = require("node:http");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");
const WS = require("ws");
const { PrismaClient } = require("@prisma/client");
const { encodeBase64Url, signPayload } = require("../lib/session.cjs");
const { attach } = require("../scripts/team-socket.cjs");
const { run } = require("../scripts/team-engine.cjs");
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.match(url.searchParams.get("schema"), /^team_load_\d+$/);
process.env.ADMIN_SESSION_SECRET = randomUUID();
const db = new PrismaClient();
const server = http.createServer();
let service,
  origin,
  cookie,
  failNextTransaction = false;
// Simulate a transient failure at the DB boundary without stopping PostgreSQL.
const faultDB = new Proxy(db, {
  get(target, prop) {
    if (prop === "$transaction" && failNextTransaction) {
      failNextTransaction = false;
      return async () => {
        throw Error("Injected outage");
      };
    }
    return target[prop];
  },
});
server.on("upgrade", (...args) => service.upgrade(...args));
async function until(check) {
  const deadline = Date.now() + 9000;
  while (!check()) {
    if (Date.now() > deadline) throw Error("Timeout " + String(check));
    await wait(2);
  }
}
async function connect(hello, auth = false) {
  const ws = new WS(origin.replace("http", "ws") + "/team-ws", {
    origin,
    headers: auth ? { Cookie: cookie } : {},
  });
  const client = {
    ws,
    acks: new Map(),
    states: [],
    send(cmd) {
      ws.send(JSON.stringify(cmd));
    },
  };
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw);
    if (msg.type === "state") {
      client.state = msg.state;
      client.states.push([performance.now(), msg.state]);
    } else if (msg.type === "telemetry") client.telemetry = msg.status;
    else if (msg.type === "denied") client.denied = true;
    else if (msg.type === "ack") client.acks.set(msg.id, { ...msg, time: performance.now() });
  });
  await once(ws, "open");
  client.send(hello);
  await until(() => client.state || client.denied);
  return client;
}
const p95 = (arr) => +arr.sort((a, b) => a - b)[Math.ceil(arr.length * 0.95) - 1].toFixed(2);
async function exercise(n, sessionId) {
  const consoleLogin = { role: "host", sessionId };
  const h = await connect(consoleLogin, true);
  const act = async (type, data = {}) => {
    const { version } = h.state;
    const id = randomUUID();
    h.send({ type, id, sessionId, version, ...data });
    await until(() => h.acks.has(id));
    assert.equal(h.acks.get(id).error, undefined);
    await until(() => h.state.version > version);
  };
  const displayLogin = { role: "display", token: h.state.displayUrl.split("#")[1] };
  let display = await connect(displayLogin);
  const logins = h.state.teams.map((t) => ({
    role: "team",
    token: t.url.split("#")[1],
    device: randomUUID(),
  }));
  const clients = await Promise.all(logins.map((t) => connect(t)));
  if (n === 2) {
    assert((await connect(consoleLogin)).denied);
    assert((await connect({ ...logins[0], device: randomUUID() })).denied);
    assert((await connect({ ...logins[0], token: logins[0].token + "x" })).denied);
    assert((await connect({ ...logins[0], role: "display" })).denied);
    const readonly = await connect(displayLogin);
    await until(() => display.denied);
    assert((await connect({ ...displayLogin, device: randomUUID(), resume: true })).denied);
    assert((await connect({ ...displayLogin, role: "team", device: randomUUID() })).denied);
    readonly.send({ type: "start", id: randomUUID(), sessionId, version: 0 });
    await until(() => readonly.denied);
    for (const type of ["correct", "adjust", "buzz"]) {
      const intruder = await connect(displayLogin);
      intruder.send({ type, id: randomUUID(), sessionId, version: 0, teamId: h.state.teams[0].id, delta: 1 });
      await until(() => intruder.denied);
    }
    await act("rotate", { teamId: null });
    assert((await connect(displayLogin)).denied);
    displayLogin.token = h.state.displayUrl.split("#")[1];
    display = await connect(displayLogin);
    const status = {
      active: true,
      wakeLock: false,
      fullscreen: true,
      muted: false,
      playback: "ready",
      roundId: display.state.roundId,
      mediaId: null,
      position: 0,
      duration: 0,
      volume: 1,
    };
    display.send({ type: "displayStatus", version: display.state.version, status });
    await until(() => h.telemetry?.active);
    const reconnect = randomUUID();
    h.send({ type: "reconnectDisplay", sessionId, version: h.state.version, id: reconnect });
    await until(() => h.acks.has(reconnect) && display.ws.readyState === WS.CLOSED && !h.state.displayOnline);
    assert(!h.acks.get(reconnect).error);
    assert(h.state.displaySeen);
    display = await connect(displayLogin);
    assert(display.states[0][1].fresh);
    assert(
      !display.state.queue && !display.state.topics && !display.state.quizzes && !display.state.displayUrl,
    );
    assert(display.state.teams.every((t) => t.online && !t.url));
    const wrongOrigin = new WS(origin.replace("http", "ws") + "/team-ws", {
      origin: "https://invalid.example",
    });
    await new Promise((resolve, reject) =>
      wrongOrigin.on("error", resolve).on("open", () => reject(Error("Origin accepted"))),
    );
  }
  if (n === 2) {
    failNextTransaction = true;
    const id = randomUUID();
    h.send({ type: "start", id, sessionId, version: h.state.version });
    await until(() => h.acks.has(id));
    assert(h.acks.get(id).error);
    assert.equal(h.state.status, "lobby");
  }
  await act("start", { intro: true });
  await until(() => display.state.phase === "intro");
  assert(!display.state.question);
  assert.equal(display.state.quiz.points, 3);
  assert.equal(display.state.quiz.count, 4);
  await act("next");
  const serverMs = [],
    ackMs = [],
    hostMs = [];
  for (let cycle = 0; cycle < 4; cycle++) {
    if (cycle) await act("next");
    assert.equal(h.state.phase, "open");
    const { roundId } = h.state;
    await until(() => clients.every((c) => c.state.roundId === roundId && c.state.phase === "open"));
    const events = clients.map(() => ({ id: randomUUID(), type: "buzz", roundId }));
    if (n === 2 && !cycle) {
      const spoof = { ...events[0], id: randomUUID(), teamId: clients[1].state.team.id };
      clients[0].send(spoof);
      await until(() => clients[0].acks.has(spoof.id));
      assert(clients[0].acks.get(spoof.id).error);
    }
    const begin = performance.now();
    clients.forEach((c, i) => c.send(events[i]));
    await until(() => h.state.queue.length === n && clients.every((c, i) => c.acks.has(events[i].id)));
    const positions = clients.map((c, i) => {
      const ack = c.acks.get(events[i].id);
      assert(!ack.error, ack.error);
      serverMs.push(ack.elapsed);
      ackMs.push(ack.time - begin);
      assert.equal(h.state.queue[ack.result.position - 1].teamId, c.state.team.id);
      hostMs.push(
        h.states.find(([, s]) => s.roundId === roundId && s.queue.length >= ack.result.position)[0] - begin,
      );
      return ack.result.position;
    });
    assert.equal(new Set(positions).size, n);
    const retry = clients[0];
    // Discard the first ack and replay the same id after a simulated delay.
    retry.acks.clear();
    if (!cycle) await wait(120);
    retry.send(events[0]);
    await until(() => retry.acks.has(events[0].id));
    assert.equal(retry.acks.get(events[0].id).result.position, positions[0]);
    if (!cycle) {
      retry.ws.terminate();
      const t = performance.now();
      clients[0] = await connect(logins[0]);
      assert.equal(clients[0].state.buzz.position, positions[0]);
      console.log(n, "restore ms", Math.round(performance.now() - t));
    }
    if (n === 2 && !cycle) {
      const first = h.state.currentTeamId;
      await act("results", { mode: "quiz" });
      await until(() => display.state.results === "quiz" && clients.every((c) => c.state.results));
      await act("results", { mode: null });
      await until(() => clients.every((c) => !c.state.results));
      assert.equal(first, h.state.currentTeamId);
      assert.equal(h.state.queue.length, n);
      await act("wrong", { teamId: first });
      await until(() => display.state.wrongTeamId === first);
      assert.notEqual(display.state.currentTeamId, first);
      await act("undo");
      await until(() => !display.state.wrongTeamId && display.state.currentTeamId === first);
    }
    const teamId = h.state.currentTeamId;
    const version = h.state.version;
    await act("correct", { teamId });
    await until(
      () => clients.every((c) => c.state.phase === "closed") && display.state.winnerTeamId === teamId,
    );
    assert.equal(display.state.awardedPoints, 3);
    assert(!display.state.question.answer);
    for (const c of clients) {
      assert.equal(c.state.buzz.awardedPoints, c.state.team.id === teamId ? 3 : 0);
      assert.equal(c.state.buzz.status, c.state.team.id === teamId ? "correct" : "blocked");
    }
    const dup = randomUUID();
    h.send({ type: "correct", id: dup, teamId, sessionId, version });
    await until(() => h.acks.has(dup));
    assert(h.acks.get(dup).error);
    assert.equal(
      h.state.teams.reduce((s, t) => s + t.sessionPoints, 0),
      (cycle + 1) * 3,
    );
    assert(
      !display.states.some(([, s]) => s.phase !== "revealed" && JSON.stringify(s).includes("SECRET_ANSWER")),
    );
    await act("reveal");
    await until(() => display.state.question?.answer === "SECRET_ANSWER");
    assert(!clients.some((c) => JSON.stringify(c.states).includes("SECRET_ANSWER")));
  }
  console.log({
    n,
    presses: ackMs.length,
    serverP95: p95(serverMs),
    ackP95: p95(ackMs),
    hostP95: p95(hostMs),
  });
  if (n === 2) {
    await act("disconnect", { teamId: clients[0].state.team.id });
    await until(() => clients[0].denied);
    assert((await connect(logins[0])).denied);
  }
  await act("finish");
  await until(() => display.state.status === "completed");
  assert((await connect(displayLogin)).denied);
  assert((await connect(logins[1])).denied);
  h.ws.close();
}
async function main() {
  service = attach(faultDB);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  const admin = await db.adminUser.create({ data: { username: randomUUID(), passwordHash: "disabled" } });
  const payload = encodeBase64Url(JSON.stringify({ userId: admin.id, exp: Date.now() / 1000 + 1200 }));
  cookie = "quiz_admin_session=" + payload + "." + signPayload(payload);
  const type = await db.quizType.upsert({
    where: { type: "description" },
    update: {},
    create: { name: "QA", slug: "description", type: "description" },
  });
  const topic = await db.topicCard.create({
    data: {
      title: "Test",
      description: "QA",
      published: true,
      quizTypeId: type.id,
      questions: {
        create: Array.from({ length: 4 }, (_, i) => ({
          title: "Question " + i,
          answer: "SECRET_ANSWER",
          mediaType: "text",
          sortOrder: i,
        })),
      },
    },
  });
  const teams = await Promise.all(
    Array.from({ length: 50 }, (_, i) => db.team.create({ data: { name: "QA " + i, color: "#abcdef" } })),
  );
  for (const n of [2, 4, 8, 16, 32, 50]) {
    const { sessionId } = await run(
      db,
      { role: "host", adminId: admin.id },
      {
        type: "createSession",
        name: "QA",
        teamIds: teams.slice(0, n).map((t) => t.id),
        quizzes: [{ topicId: topic.id, points: 3 }],
      },
    );
    await exercise(n, sessionId);
  }
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await service.close();
    server.close();
    await db.$disconnect();
  });
