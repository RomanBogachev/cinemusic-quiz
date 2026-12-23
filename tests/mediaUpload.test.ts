import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readMediaUpload } from "../lib/mediaUpload";

function upload(body: FormData) {
  return new Request("http://localhost/api/upload", { method: "POST", body });
}

test("media upload rejects oversized requests before parsing", async () => {
  const request = upload(new FormData());
  request.headers.set("content-length", String(501 * 1024 * 1024));
  await assert.rejects(readMediaUpload(request, ""), { status: 413 });
  assert.equal(request.bodyUsed, false);
});

test("media upload validates decoded content, accepts either field order and rejects extra files", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "cinemusic-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const image = await readFile("public/formats/photo.webp");
  const file = new Blob([image], { type: "image/webp" });
  const form = new FormData();
  form.set("file", file, "photo.webp");
  form.set("kind", "image");
  const path = join(root, "image");
  const result = await readMediaUpload(upload(form), path);
  assert.deepEqual(result, { kind: "image", ext: ".webp", duration: null });
  assert.deepEqual(await readFile(path), image);

  form.append("file", file, "extra.webp");
  await assert.rejects(readMediaUpload(upload(form), join(root, "extra")), { status: 400 });
  form.delete("file");
  form.set("file", file, "photo.webp");
  await readMediaUpload(upload(form), join(root, "second"));
  form.set("file", new Blob([image], { type: "video/mp4" }), "clip.mp4");
  form.set("kind", "video");
  await assert.rejects(readMediaUpload(upload(form), join(root, "wrong")), { status: 400 });
  for (const value of ["", "not a movie"]) {
    form.set("file", new Blob([value], { type: "video/mp4" }), "clip.mp4");
    await assert.rejects(readMediaUpload(upload(form), join(root, value || "empty")), { status: 400 });
  }
});
