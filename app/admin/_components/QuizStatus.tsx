import type { CatalogItem } from "@/lib/adminCatalog";

type StatusProps = Pick<CatalogItem, "published" | "valid" | "complete" | "total">;

export function QuizStatus({ published, valid, complete, total }: StatusProps) {
  const state = published ? (valid ? "live" : "review") : valid ? "ready" : complete ? "working" : "draft";
  const label = published
    ? valid ? "Опубликован" : "Опубликован · проверить"
    : valid ? "Готов к публикации"
    : complete && complete === total ? "Проверить квиз"
    : complete ? "В процессе наполнения" : "Черновик";
  return <span className="studio-state" data-state={state}>{label}</span>;
}
