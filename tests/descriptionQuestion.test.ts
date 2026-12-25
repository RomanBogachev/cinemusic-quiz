import test from "node:test";
import assert from "node:assert/strict";
import { DESCRIPTION_LIMIT, descriptionLength } from "../lib/description";
import { getMediaTypeFromQuizType } from "../lib/mediaTypes";
import { catalogReady, ready } from "../lib/ready";
import { descriptionQuestionSchema, descriptionUpdateSchema, questionSchema } from "../lib/validation";

const full = "👩".repeat(DESCRIPTION_LIMIT);
const task = {
  topicCardId: "demo", mediaType: "text", answer: "Ответ", title: full,
  mediaFilePath: null, audioStart: null, audioEnd: null, videoStart: null, videoEnd: null,
};

test("description counts Unicode points, whitespace and line breaks without truncation", () => {
  assert.equal(getMediaTypeFromQuizType("description"), "text");
  assert.equal(descriptionLength(full), DESCRIPTION_LIMIT);
  const title = "  Абзац\n\nЕщё один  ";
  const parsed = descriptionQuestionSchema.parse({ ...task, mediaFilePath: undefined, title });
  assert.equal(parsed.mediaFilePath, null);
  assert.equal(parsed.title, title);
  for (const invalid of [{ title: " \n " }, { title: full + " " }, { answer: " " }, { mediaFilePath: "/x" }, { videoMuted: true }]) {
    assert.equal(descriptionQuestionSchema.safeParse({ ...task, ...invalid }).success, false);
    assert.equal(descriptionUpdateSchema.safeParse({ ...task, ...invalid }).success, false);
  }
  assert.equal(questionSchema.safeParse({ ...task, title: full + "!" }).success, true);
});

test("description publication and catalog agree without requiring media", async () => {
  const cases = [task, { ...task, title: null }, { ...task, title: full + "!" }, { ...task, answer: "" }];
  const check = await catalogReady(cases);
  assert.deepEqual(cases.map(q => check(q, "description")), [true, false, false, false]);
  assert.deepEqual(cases.map(q => ready(q, "description")), [true, false, false, false]);
  assert.equal(ready(cases[2], "photo"), true);
});
