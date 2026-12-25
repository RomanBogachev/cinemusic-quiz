import test from "node:test";
import assert from "node:assert/strict";
import { catalogReady, problem, ready } from "../lib/ready";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = {
  answer: "Ответ",
  title: "Вопрос",
  mediaType: "text",
  mediaFilePath: null,
  audioStart: null,
  audioEnd: null,
  videoStart: null,
  videoEnd: null,
};
test("readiness distinguishes input problems from missing files", () => {
  assert.equal(problem(base), null);
  assert.equal(problem({ ...base, answer: " " }), "Заполните ответ");
  assert.equal(problem({ ...base, title: null }), "Добавьте текст вопроса");
  assert.equal(problem({ ...base, mediaType: "image" }), "Добавьте файл");
  assert.equal(
    problem({ ...base, mediaType: "audio", mediaFilePath: "/uploads/audio/test.mp3", audioStart: 2, audioEnd: 1 }),
    "Проверьте границы аудио",
  );
});
test("catalog and publication agree on unavailable, empty and present files", async () => {
  const original = process.env.UPLOAD_DIR;
  const root = await mkdtemp(join(tmpdir(), "quiz-ready-"));
  try {
    process.env.UPLOAD_DIR = root;
    await mkdir(join(root, "images"));
    await writeFile(join(root, "images", "ok.jpg"), "fixture");
    await writeFile(join(root, "images", "empty.jpg"), "");
    const items = ["ok", "ok", "empty", "absent"].map((name) => ({
      ...base,
      mediaType: "image",
      mediaFilePath: "/uploads/images/" + name + ".jpg",
    }));
    const check = await catalogReady(items);
    assert.deepEqual(items.map(q => check(q)), [true, true, false, false]);
    assert.deepEqual(items.map(q => check(q)), items.map(q => ready(q)));
    assert.equal(check(base), true);
  } finally {
    if (original === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = original;
    await rm(root, { recursive: true });
  }
});
