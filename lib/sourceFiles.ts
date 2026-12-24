import path from "node:path";
import { isAllowedExtension, uploadRoot } from "./files";

export const sourcePrefix = "/api/admin/audio/";
export const legacyPrefix = "/uploads/audio/";

// Keep originals outside both Next's public tree and the nginx uploads alias.
export function sourceRoot() {
  const root = path.resolve(uploadRoot());
  const dir = path.resolve(process.env.AUDIO_SOURCE_DIR || path.join(root, "..", "audio-sources"));
  const publicDir = path.resolve("public");
  if ([root, publicDir].some((base) => dir === base || dir.startsWith(base + path.sep)))
    throw new Error("Настройте закрытый каталог AUDIO_SOURCE_DIR вне public и uploads");
  return dir;
}

export function audioSourcePath(url: string) {
  const prefix = url.startsWith(sourcePrefix) ? sourcePrefix : legacyPrefix;
  const name = url.slice(prefix.length);
  if (!url.startsWith(prefix) || !/^[\w.-]+$/.test(name) || !isAllowedExtension("audio", name))
    throw new Error("Некорректный путь исходного трека");
  return path.join(prefix === sourcePrefix ? sourceRoot() : path.join(uploadRoot(), "audio"), name);
}

export function editorSource(url: string) {
  return url.startsWith(legacyPrefix) ? sourcePrefix + "legacy/" + url.slice(legacyPrefix.length) : url;
}
