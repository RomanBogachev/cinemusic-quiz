import assert from "node:assert/strict";
import test from "node:test";
import { contentNotes } from "../lib/contentNotes";
import { questionSchema, questionUpdateSchema } from "../lib/validation";

test("legacy notes are derived once, can be edited and cleared", () => {
  const legacy = {
    source: { title: "Demo", originalTitle: "Demo", year: 2000 },
    media: { description: "Кадр", searchQueries: ["Кадр", "Поиск"] },
    adminNotes: "Первая\nВторая",
  };
  const notes = contentNotes(legacy);
  assert.equal(notes, "Demo (2000)\nКадр\nПоиск\nПервая\nВторая");
  assert.equal(contentNotes({ ...legacy, notes }), notes);
  for (const text of ["", "  Первая\nВторая  "]) {
    const patch = questionUpdateSchema.parse({ metadata: { notes: text } });
    assert.equal(contentNotes({ ...legacy, ...patch.metadata }), text);
  }
  assert.equal(contentNotes(null), "");
});

test("only legacy text questions require a prompt", () => {
  const base = { topicCardId: "demo", answer: "Ответ", mediaFilePath: null };
  for (const mediaType of ["image", "audio", "video"]) {
    const result = questionSchema.parse({ ...base, mediaType });
    assert.equal(result.title, undefined);
  }
  const text = { ...base, mediaType: "text" };
  assert.equal(questionSchema.safeParse(text).success, false);
  assert.equal(questionSchema.parse({ ...text, title: "Текст" }).title, "Текст");
});
