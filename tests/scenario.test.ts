import { test } from "node:test";
import assert from "node:assert/strict";
import { scenario } from "../lib/scenario";
import example from "../public/templates/example.json";
import minimal from "../public/templates/minimal.json";
test("examples and media-free draft", () => {
  for (const data of [example, minimal]) assert.deepEqual(scenario.parse(data), data);
});
test("reject invalid documents", () => {
  const quiz = example.quiz;
  const image = quiz.questions[0];
  for (const data of [
    {},
    { ...example, schemaVersion: "2.0" },
    ...[
      { title: " " },
      { category: "cinema" },
      { questions: [] },
      { questions: [image, image] },
      ...[
        { question: " ", type: "text", media: undefined },
        { type: "video" },
        { type: "other" },
        { mediaFilePath: "x" },
        { order: 0 },
        { answer: { correct: " " } },
        { answer: { correct: "ok", aliases: [] } },
      ].map((change) => ({ questions: [{ ...image, ...change }] })),
    ].map((change) => ({ ...example, quiz: { ...quiz, ...change } })),
  ])
    assert.equal(scenario.safeParse(data).success, false);
});
