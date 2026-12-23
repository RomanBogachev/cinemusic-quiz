import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreQuiz } from "../components/restoreQuiz";

const questions = [{ id: "a" }, { id: "b" }];
test("restores shuffled order, current item and completion", () => {
  for (const index of [0, 1, 2]) {
    const restored = restoreQuiz(questions, JSON.stringify({ ids: ["b", "a"], index }));
    assert.equal(restored?.position, index);
    assert.equal(restored?.order[0], questions[1]);
  }
});
test("rejects malformed, stale, duplicate and out-of-range progress", () => {
  for (const ids of [["a"], ["b", "b"], ["a", "c"], ["b", "a", "c"]]) {
    assert.equal(restoreQuiz(questions, JSON.stringify({ ids, index: 0 })), null);
  }
  for (const index of [-1, 3, 0.5]) {
    assert.equal(restoreQuiz(questions, JSON.stringify({ ids: ["a", "b"], index })), null);
  }
  assert.equal(restoreQuiz(questions, "{"), null);
});
