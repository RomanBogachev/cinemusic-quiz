function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function line(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// An explicitly cleared note must not resurrect the legacy fields on the next edit.
export function contentNotes(value: unknown): string {
  const meta = record(value);
  if (typeof meta.notes === "string") return meta.notes;
  const source = record(meta.source);
  const media = record(meta.media);
  const titles = new Set([line(source.title), line(source.originalTitle)].filter(Boolean));
  const title = [...titles].join(" / ");
  const lines = new Set<string>();
  function add(text: string, label = "") {
    if (text) lines.add(label + text);
  }
  add(source.year ? (title ? title + " (" + source.year + ")" : String(source.year)) : title);
  add(line(source.performer), "Исполнитель: ");
  add(line(source.composer), "Композитор: ");
  add(line(source.referenceUrl) || line(meta.referenceUrl));
  add(line(media.description));
  if (media.recommendedDurationSeconds) add(String(media.recommendedDurationSeconds) + " с", "Рекомендуемая длительность: ");
  if (Array.isArray(media.searchQueries)) media.searchQueries.forEach(query => add(line(query)));
  const difficulty = { easy: "легко", medium: "средне", hard: "сложно" };
  if (typeof meta.difficulty === "string" && Object.hasOwn(difficulty, meta.difficulty))
    add(difficulty[meta.difficulty as keyof typeof difficulty], "Сложность: ");
  add(line(meta.adminNotes));
  return [...lines].join("\n");
}
