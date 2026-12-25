// JSON Schema maxLength also counts Unicode code points, including spaces and line breaks.
export const DESCRIPTION_LIMIT = 500;

export function descriptionLength(value: string) {
  return Array.from(value).length;
}

export function descriptionProblem(value: string | null | undefined) {
  if (!value?.trim()) return "Введите описание задания";
  return descriptionLength(value) > DESCRIPTION_LIMIT
    ? `Описание задания не должно превышать ${DESCRIPTION_LIMIT} символов`
    : null;
}
