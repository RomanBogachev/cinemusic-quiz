import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const {
  run,
  catalog,
  snapshot,
  publicQuestion,
  mediaState,
  rememberPosition,
  runBuzzBatch,
} = require("../scripts/team-engine.cjs");

test("Audio snapshots only expose clip URLs, never original sources or metadata", () => {
  const item = publicQuestion({
    mediaType: "audio",
    mediaFilePath: "/uploads/audio/source.mp3",
    metadata: { private: true },
    audioOnePath: "/uploads/audio/source.mp3",
    audioFivePath: "/uploads/audio/clip.mp3",
    id: "audio",
  });
  assert.equal(item.mediaFilePath, "");
  assert.equal(item.audioOnePath, "/api/audio/play/audio?seconds=1");
  assert.equal(item.audioFivePath, "/uploads/audio/clip.mp3");
  assert.equal(item.metadata, undefined);
});

test("Manual media controls keep clip-relative time, mute and duration", () => {
  const video = { mediaType: "video", videoStart: 10, videoEnd: 20, videoMuted: true };
  const play = mediaState(video, null, { action: "play" }, 1000);
  assert.equal(play.muted, true);
  const mute = mediaState(video, play, { action: "unmute" }, 2500);
  assert.equal(mute.action, "play");
  assert.equal(mute.muted, false);
  assert.equal(mute.position, 1.5);
  const pause = mediaState(video, mute, { action: "pause" }, 4000);
  assert.equal(pause.position, 3);
  assert.equal(mediaState(video, pause, { action: "play" }, 9999).position, 3);
  assert.equal(mediaState(video, pause, { action: "stop" }, 9999).position, 0);
});

test("Non-hosts and invalid commands rejected before data access", async () => {
  const host = { role: "host", adminId: "test" };
  for (const role of ["display", "team"]) {
    await assert.rejects(run(null, { role }, { type: "createTeam" }), /ведущего/);
  }
  for (const points of [0, -1, 0.1, 10001]) {
    await assert.rejects(
      run(null, host, { type: "price", sessionId: "fake", version: 1, index: 0, points }),
      /параметры/,
    );
  }
});

const url = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
const local = url?.hostname === "127.0.0.1" && url?.searchParams.get("schema") === "team_engine_test";
test(
  "PostgreSQL: FIFO, stale commands, scoring, undo, isolation and recovery",
  { skip: !local },
  async (t) => {
    const db = new PrismaClient();
    t.after(() => db.$disconnect());
    const admin = { role: "host", adminId: randomUUID() };
    const send = (type: string, fields = {}) => run(db, admin, { type, id: randomUUID(), ...fields });
    const quizType = await db.quizType.upsert({
      where: { type: "description" },
      create: { type: "description", slug: "description", name: "Описание" },
      update: {},
    });
    const topic = await db.topicCard.create({
      data: {
        title: "Тест",
        description: "",
        published: true,
        quizTypeId: quizType.id,
        questions: { create: [{ mediaType: "text", title: "Вопрос", answer: "Ответ" }] },
      },
    });
    const teamIds: string[] = [];
    for (let i = 0; i < 2; i++)
      teamIds.push((await send("createTeam", { name: randomUUID(), color: "#1254ff" })).teamId);
    const quizzes = [{ topicId: topic.id, points: 2 }];
    const { sessionId } = await send("createSession", { name: "Тест", teamIds, quizzes });
    const read = () => snapshot(db, sessionId);
    const act = async (type: string, fields = {}) =>
      send(type, { sessionId, version: (await read()).version, ...fields });
    await db.teamAccess.updateMany({ where: { sessionId }, data: { device: "test-device" } });
    const input = (teamId: string, roundId: string) => ({
      actor: { role: "team", sessionId, teamId, device: "test-device", receivedAt: 123 },
      cmd: { type: "buzz", roundId, id: randomUUID() },
    });
    await act("test", { enabled: true });
    const check = input(teamIds[0], (await read()).roundId);
    await run(db, check.actor, check.cmd);
    assert.equal((await read()).queue.length, 0);
    await act("start");
    await assert.rejects(run(db, check.actor, check.cmd), /сменился/);
    const first = input(teamIds[0], (await read()).roundId);
    const second = input(teamIds[1], first.cmd.roundId);
    assert.equal((await read()).phase, "open");
    await assert.rejects(act("next"), /проверьте/);
    await assert.rejects(run(db, { ...first.actor, device: "other" }, first.cmd), /доступа/);
    const batch = await runBuzzBatch(db, [first, second, first]);
    assert.deepEqual(
      batch.map((row: { position: number }) => row.position),
      [1, 2, 1],
    );
    assert.equal((await run(db, second.actor, second.cmd)).position, 2);
    await assert.rejects(act("correct", { teamId: teamIds[1] }), /не отвечает/);
    await act("wrong", { teamId: teamIds[0] });
    assert.equal((await read()).currentTeamId, teamIds[1]);
    await act("undo");
    assert.equal((await read()).currentTeamId, teamIds[0]);
    const version = (await read()).version;
    const correct = () => send("correct", { teamId: teamIds[0], sessionId, version });
    const duplicate = await Promise.allSettled([correct(), correct()]);
    assert.equal(duplicate.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await read()).phase, "closed");
    await act("undo");
    assert.equal((await read()).currentTeamId, teamIds[0]);
    await act("wrong", { teamId: teamIds[0] });
    await act("wrong", { teamId: teamIds[1] });
    assert.equal((await read()).phase, "closed");
    await act("undo");
    await act("correct", { teamId: teamIds[1] });
    await act("reveal");
    await assert.rejects(act("undo"), /Подтвердите/);
    await act("undo", { confirm: true });
    assert.equal((await read()).phase, "revealed");
    await act("addQuiz", { topicId: topic.id, points: 3 });
    await act("next");
    assert.equal((await read()).phase, "open");
    assert.deepEqual((await read()).queue, []);
    await assert.rejects(run(db, first.actor, first.cmd), /сменился/);
    const another = input(teamIds[1], (await read()).roundId);
    await run(db, another.actor, another.cmd);
    await act("correct", { teamId: teamIds[1] });
    await db.$disconnect();
    const recovered = await read();
    assert.equal(recovered.queue[0].status, "correct");
    const scores = recovered.teams.find((r: { id: string }) => r.id === teamIds[1]);
    assert.equal(scores.sessionPoints, 3);
    assert.equal(scores.quizPoints, 3);
    assert.equal(scores.points, 3);
    assert.equal(recovered.awardedPoints, 3);
    await act("next");
    assert.equal((await read()).phase, "completed");
    assert.deepEqual((await read()).queue, []);
    await act("finish");
    await assert.rejects(run(db, another.actor, another.cmd), /доступа/);
    const next = await send("createSession", { name: "Тест", teamIds, quizzes });
    assert.equal(
      (await snapshot(db, next.sessionId)).teams.find((r: { id: string }) => r.id === teamIds[1]).points,
      3,
    );
    const change = { teamId: teamIds[1], reason: "Тест", delta: -1, id: randomUUID() };
    await send("adjust", change);
    await send("adjust", change);
    assert.equal((await db.team.findUniqueOrThrow({ where: { id: teamIds[1] } })).points, 2);
    await send("reset", { teamId: teamIds[1] });
    const entry = (await catalog(db)).teams.find((r: { id: string }) => r.id === teamIds[1]);
    assert.equal(entry.points, 0);
    assert.equal(entry.sessions, 1);
    assert.equal(entry.quizzes, 2);
    assert.equal(entry.correct, 1);

    // No answer, reveal with pending teams, then release the next round automatically.
    const empty = await send("createSession", {
      name: "Без победителя",
      teamIds,
      quizzes: [...quizzes, ...quizzes, ...quizzes],
    });
    const readEmpty = () => snapshot(db, empty.sessionId);
    const step = async (type: string, fields = {}) =>
      send(type, { sessionId: empty.sessionId, version: (await readEmpty()).version, ...fields });
    await db.teamAccess.updateMany({
      where: { sessionId: empty.sessionId },
      data: { device: "test-device" },
    });
    const press = async (teamId: string) => {
      const job = input(teamId, (await readEmpty()).roundId);
      return run(db, { ...job.actor, sessionId: empty.sessionId }, job.cmd);
    };
    await step("start", { intro: true });
    assert.equal((await readEmpty()).phase, "intro");
    assert.equal((await readEmpty()).question, null);
    await assert.rejects(press(teamIds[0]), /закрыт/);
    await step("next");
    await step("reveal");
    await assert.rejects(press(teamIds[0]), /закрыт/);
    await step("next");
    assert.equal((await readEmpty()).phase, "intro");
    await step("next");
    await press(teamIds[0]);
    const queue = (await readEmpty()).queue;
    for (const mode of ["quiz", "session", "total"]) {
      await step("results", { mode });
      await assert.rejects(press(teamIds[1]), /закрыт/);
      await assert.rejects(step("reveal"), /вернитесь/);
      assert.deepEqual((await readEmpty()).queue, queue);
    }
    await step("results", { mode: null });
    assert.equal((await readEmpty()).currentTeamId, teamIds[0]);
    assert.equal((await press(teamIds[1])).position, 2);
    await step("reveal");
    assert.equal((await readEmpty()).queue[0].status, "blocked");
    assert.equal((await readEmpty()).queue[1].status, "blocked");
    await step("next");
    assert.equal((await readEmpty()).phase, "intro");
    await step("next");
    await press(teamIds[0]);
    await step("correct", { teamId: teamIds[0] });
    await assert.rejects(press(teamIds[1]), /закрыт/);
    await step("undo");
    assert.equal((await press(teamIds[1])).position, 2);
    await step("wrong", { teamId: teamIds[0] });
    await step("wrong", { teamId: teamIds[1] });
    await step("reveal");
    assert.equal((await readEmpty()).awardedPoints, 0);
    assert.deepEqual(
      (await readEmpty()).teams.map((team: { sessionPoints: number }) => team.sessionPoints),
      [0, 0],
    );
    await step("next");
    await step("finish");
  },
);

test(
  "PostgreSQL: draft, invitations, paused game, video reveal, stale access and history",
  { skip: !local },
  async (t) => {
    const db = new PrismaClient();
    t.after(() => db.$disconnect());
    const admin = { role: "host", adminId: randomUUID() };
    const send = (type: string, fields = {}) => run(db, admin, { type, id: randomUUID(), ...fields });
    const quizType = await db.quizType.upsert({
      where: { type: "video" },
      create: { type: "video", slug: "video", name: "Видео" },
      update: {},
    });
    const topic = await db.topicCard.create({
      data: {
        title: "Тестовый клип",
        description: "",
        published: true,
        quizTypeId: quizType.id,
        questions: {
          create: [
            {
              mediaType: "video",
              mediaFilePath: "/uploads/video/test.mp4",
              videoStart: 10,
              videoEnd: 20,
              videoMuted: true,
              videoUnmuteOnAnswer: true,
              answer: "Тест",
            },
          ],
        },
      },
    });
    const { teamId } = await send("createTeam", { name: randomUUID(), color: "#1254ff" });
    const { sessionId } = await send("createSession", {
      name: "Тест",
      teamIds: [teamId],
      quizzes: [{ topicId: topic.id }],
      draft: true,
    });
    const read = () => snapshot(db, sessionId);
    const act = async (type: string, fields = {}) =>
      send(type, { sessionId, version: (await read()).version, ...fields });
    await assert.rejects(send("deleteTeam", { teamId }), /завершите/);
    await assert.rejects(act("start"));
    await act("lobby");
    await act("price", { index: 0, points: 6 });
    const where = { sessionId_teamId: { sessionId, teamId } };
    const prior = await db.teamAccess.findUniqueOrThrow({ where });
    await act("rotate", { teamId });
    const access = await db.teamAccess.update({ where, data: { device: "device" } });
    assert.notEqual(prior.secret, access.secret);
    await act("start");
    await act("media", { action: "play" });
    const original = await read();
    await rememberPosition(db, sessionId, original.roundId, original.media.id, 2);
    await rememberPosition(db, sessionId, "stale", original.media.id, 9);
    assert.equal((await read()).version, original.version);
    await act("media", { action: "volume", volume: 0.4 });
    assert.equal((await read()).media.id, original.media.id);
    await act("results", { mode: "quiz" });
    assert.equal((await read()).media.position, 2);
    await act("results", { mode: null });
    assert.equal((await read()).media.action, "pause");
    await act("media", { action: "play" });
    const playing = (await read()).media;
    assert.equal(playing.muted, true);
    await assert.rejects(act("media", { action: "unmute" }), /Звук/);
    assert.equal((await read()).phase, "open");
    await act("pause");
    const actor = { role: "team", sessionId, teamId, device: "device", secret: access.secret };
    const cmd = { type: "buzz", roundId: (await read()).roundId, id: randomUUID() };
    await assert.rejects(run(db, actor, cmd), /закрыт/);
    await act("resume");
    assert.equal((await read()).media.action, "pause");
    await act("media", { action: "play" });
    const resumed = (await read()).media;
    await assert.rejects(run(db, { ...actor, secret: prior.secret }, cmd), /доступа/);
    await run(db, actor, cmd);
    await act("close");
    await assert.rejects(act("next"), /проверьте/);
    await act("open");
    assert.equal((await read()).currentTeamId, teamId);
    await act("correct", { teamId });
    const scored = await read();
    assert.equal(scored.teams[0].points, 6);
    assert.deepEqual(scored.media, resumed);
    await act("reveal");
    const revealed = await read();
    assert.equal(revealed.media.volume, 0.4);
    assert.equal(revealed.media.muted, false);
    assert.equal(revealed.media.position, 0);
    assert.equal(revealed.media.action, "play");
    await act("revoke", { teamId });
    await assert.rejects(run(db, actor, cmd), /доступа/);
    await act("finish");
    await send("archive", { teamId, archived: true });
    await send("deleteTeam", { teamId });
    assert.equal((await read()).teams[0].sessionPoints, 6);
  },
);
