import { contentNotes } from "./contentNotes";
import { getMediaTypeFromQuizType } from "./mediaTypes";
import type { Scenario } from "./scenario";
import type { ScenarioV2 } from "./scenarioV2";

// Keep a single preview and transaction format. The original v1 fields are
// retained in metadata, while notes provide the editable view of those fields.
export function importQuiz(document: Scenario | ScenarioV2) {
  const { title, description, category } = document.quiz;
  const questions = document.schemaVersion === "2.0"
    ? document.quiz.questions.map(({ order, answer, notes }) => ({
        order, type: getMediaTypeFromQuizType(category), question: undefined,
        answer: { correct: answer }, notes: notes ?? "",
      }))
    : document.quiz.questions.map(({ order, answer, question, type, ...metadata }) => ({
        ...metadata, order, answer, question, type, notes: contentNotes(metadata),
      }));
  return {
    title, description, category,
    externalId: document.schemaVersion === "1.0" ? document.quiz.externalId : undefined,
    questions: questions.sort((a, b) => a.order - b.order),
  };
}
