import { statSync } from "node:fs";
import { isAllowedExtension, localPathFromPublicUpload } from "./files";
import type { Question } from "@prisma/client";
export function ready(q: Question) {
  if (!q.answer.trim()) return false;
  if (q.mediaType === "text") return !!q.title?.trim();
  const path = q.mediaFilePath,
    kind = q.mediaType;
  if (
    !path ||
    !(kind === "audio" || kind === "video" || kind === "image") ||
    !path.startsWith("/uploads/" + (kind === "image" ? "images" : kind) + "/") ||
    !isAllowedExtension(kind, path)
  )
    return false;
  try {
    const file = statSync(localPathFromPublicUpload(path));
    return (
      file.isFile() &&
      file.size > 0 &&
      (kind !== "video" || (q.videoEnd ?? 0) - (q.videoStart ?? 0) >= 0.5) &&
      (kind !== "audio" || q.audioStart != null)
    );
  } catch {
    return false;
  }
}
