// Restore only a complete permutation. Edited questions use their latest content.
export function restoreQuiz<T extends { id: string }>(questions: T[], raw: string | null) {
  if (!raw) return null;
  try {
    const { ids, index } = JSON.parse(raw);
    if (!Number.isInteger(index) || index < 0 || index > questions.length) return null;
    if (!Array.isArray(ids) || ids.length !== questions.length || new Set(ids).size !== ids.length) return null;
    const byId = new Map(questions.map((q) => [q.id, q]));
    if (!ids.every((id) => byId.has(id))) return null;
    return { order: ids.map((id) => byId.get(id)!), position: index as number };
  } catch {
    return null;
  }
}
