import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonDescription, zodToJsonSchema } from "zod-to-json-schema";
import { importQuiz } from "../lib/importScenario";
import { scenario } from "../lib/scenario";
import { scenarioV2 } from "../lib/scenarioV2";
import legacy from "../public/templates/example.json";
import { DESCRIPTION_LIMIT } from "../lib/description";
import description from "../public/templates/quiz-import.v2.0.example-description.json";
import template from "../public/templates/quiz-import.v2.0.template.json";
import photo from "../public/templates/quiz-import.v2.0.example-photo.json";
import music from "../public/templates/quiz-import.v2.0.example-music.json";
import video from "../public/templates/quiz-import.v2.0.example-video.json";
import schema from "../public/templates/quiz-import.v2.0.schema.json";

test("v2 published schema, template and all four examples match the import contract", () => {
  assert.deepEqual(zodToJsonSchema(scenarioV2, { $refStrategy: "none", postProcess: jsonDescription }), schema);
  for (const [file, type] of [[template, "text"], [description, "text"], [photo, "image"], [music, "audio"], [video, "video"]] as const) {
    const data = scenarioV2.parse(file);
    const quiz = importQuiz(data);
    assert.equal(quiz.questions.length, file.quiz.questions.length);
    quiz.questions.forEach((question, i) => {
      assert.equal(question.type, type);
      const item = data.quiz.questions[i];
      assert.equal(question.question, "description" in item ? item.description : undefined);
      assert.equal(question.answer.correct, data.quiz.questions[i].answer);
      assert.equal(question.notes, data.quiz.questions[i].notes ?? "");
    });
  }
});

test("v2 sorts nonconsecutive numbers, trims answers and preserves free-form notes", () => {
  const notes = "  первая строка\nвторая строка  ";
  const questions = [{ order: 20, answer: "  Тест  ", notes }, { order: 2, answer: "Второй" }];
  const quiz = importQuiz(scenarioV2.parse({ ...music, quiz: { ...music.quiz, questions } }));
  assert.deepEqual(quiz.questions.map((q) => q.order), [2, 20]);
  assert.equal(quiz.questions[1].notes, notes);
  assert.equal(quiz.questions[1].answer.correct, "Тест");
});

test("v2 rejects invalid versions, duplicate orders, legacy fields, media and publication data", () => {
  const q = photo.quiz.questions[0];
  const changes = [
    { type: "text" }, { question: "Текст" }, { mediaFilePath: "/uploads/image.jpg" },
    { answer: { correct: "test" } }, { answer: " " }, { notes: 1 }, { id: "x" },
    { order: 0 }, { order: -1 }, { order: 1.5 }, { order: 2147483648 }, { order: "12" },
  ];
  for (const data of [
    { ...photo, schemaVersion: "1.0" }, { ...photo, id: "x" },
    ...[{ category: "audio" }, { title: " " }, { description: "" }, { externalId: "x" }, { published: true },
      { questions: [] }, { questions: [{ order: 1 }] }, { questions: [q, { ...q, answer: "Other" }] },
      ...changes.map((change) => ({ questions: [{ ...q, ...change }] })),
    ].map((change) => ({ ...photo, quiz: { ...photo.quiz, ...change } })),
  ]) assert.equal(scenarioV2.safeParse(data).success, false);
});

test("v1 preserves original metadata, prompts, text questions and external ID alongside combined notes", () => {
  const quiz = importQuiz(scenario.parse(legacy));
  assert.equal(quiz.externalId, legacy.quiz.externalId);
  const [image, text] = quiz.questions;
  assert.equal(image.question, legacy.quiz.questions[0].question);
  assert.equal(image.answer.correct, legacy.quiz.questions[0].answer.correct);
  assert.deepEqual("source" in image && image.source, legacy.quiz.questions[0].source);
  assert.match(image.notes, /Blue/);
  assert.match(image.notes, /2024/);
  assert.match(image.notes, /без надписей/);
  assert.match(image.notes, /собственная фотография/);
  assert.equal(text.type, "text");
  assert.equal(text.question, legacy.quiz.questions[1].question);
  assert.equal(scenario.safeParse({ ...legacy, quiz: { ...legacy.quiz, category: "music" } }).success, false);
});

test("video sound defaults, normalization and category restrictions", () => {
  const file = (flags: object, category = "video") => ({
    ...video, quiz: { ...video.quiz, category, questions: [{ order: 1, answer: "Demo", ...flags }] },
  });
  const sound = (flags: object) => {
    const [q] = importQuiz(scenarioV2.parse(file(flags))).questions;
    return [q.videoMuted, q.videoUnmuteOnAnswer];
  };
  assert.deepEqual(sound({}), [false, false]);
  assert.deepEqual(sound({ videoUnmuteOnAnswer: true }), [false, false]);
  assert.deepEqual(sound({ videoMuted: false, videoUnmuteOnAnswer: true }), [false, false]);
  assert.deepEqual(sound({ videoMuted: true }), [true, false]);
  assert.deepEqual(sound({ videoMuted: true, videoUnmuteOnAnswer: true }), [true, true]);
  for (const key of ["videoMuted", "videoUnmuteOnAnswer"]) {
    for (const category of ["photo", "music"])
      assert.equal(scenarioV2.safeParse(file({ [key]: true }, category)).success, false);
    for (const invalid of [1, null, "true"])
      assert.equal(scenarioV2.safeParse(file({ [key]: invalid })).success, false);
  }
});

test("description prompts are independent of quiz descriptions and private notes", () => {
  const prompt = "А\n\n" + "🎥".repeat(DESCRIPTION_LIMIT - 3);
  const input = (fields: object, category = "description") => ({
    ...description,
    quiz: { ...description.quiz, category, questions: [{ order: 1, answer: "Demo", notes: "private", ...fields }] },
  });
  const quiz = importQuiz(scenarioV2.parse(input({ description: prompt })));
  assert.equal(quiz.description, description.quiz.description);
  assert.equal(quiz.questions[0].question, prompt);
  assert.equal(quiz.questions[0].notes, "private");
  for (const fields of [
    {}, { description: null }, { description: " \n " }, { description: prompt + " " },
    { description: prompt, videoMuted: true }, { description: prompt, answer: "" },
  ]) assert.equal(scenarioV2.safeParse(input(fields)).success, false);
  for (const category of ["photo", "music", "video"])
    assert.equal(scenarioV2.safeParse(input({ description: prompt }, category)).success, false);
});
