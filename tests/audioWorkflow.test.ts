import test from "node:test";
import assert from "node:assert/strict";
import { audioSourcePath, editorSource } from "../lib/sourceFiles";
import { mediaRange } from "../lib/mediaRange";
import { playableClip, catalogReady, ready } from "../lib/ready";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("private audio and legacy playback never expose source paths to game props", () => {
  for (const invalid of ["../a.mp3", "/uploads/audio/../a.mp3", "/api/admin/audio/a/b.mp3", "/uploads/images/a.mp3"])
    assert.throws(() => audioSourcePath(invalid));
  const mediaFilePath = "/uploads/audio/a.mp3";
  assert.equal(editorSource(mediaFilePath), "/api/admin/audio/legacy/a.mp3");
  assert.equal(playableClip({ id: "q", mediaFilePath }, mediaFilePath, 5), "/api/audio/play/q?seconds=5");
});

test("audio byte ranges support bounded, open, suffix and invalid requests", () => {
  const range = (value: string) => mediaRange(new Request("http://localhost", { headers: { range: value } }), 100, "audio/mpeg");
  assert.equal(range("bytes=0-1").headers.get("Content-Length"), "2");
  assert.equal(range("bytes=10-").headers.get("Content-Range"), "bytes 10-99/100");
  assert.equal(range("bytes=-10").headers.get("Content-Range"), "bytes 90-99/100");
  assert.equal(range("bytes=100-").status, 416);
});

test("clips-only questions stay playable without a source", async () => {
  const old = process.env.UPLOAD_DIR;
  const root = await mkdtemp(join(tmpdir(), "audio-ready-"));
  try {
    process.env.UPLOAD_DIR = root;
    await mkdir(join(root, "audio"));
    const q = { mediaType: "audio", mediaFilePath: null, audioStart: null, audioEnd: null,
      title: null, answer: "Test", videoStart: null, videoEnd: null,
      audioOnePath: "/uploads/audio/1.mp3", audioThreePath: "/uploads/audio/3.mp3",
      audioFivePath: "/uploads/audio/5.mp3", audioTenPath: "/uploads/audio/10.mp3" };
    for (const duration of [1,3,5,10]) await writeFile(join(root,"audio",duration+".mp3"),"fixture");
    assert.equal(ready(q), true);
    assert.equal((await catalogReady([q]))(q), true);
    assert.equal(ready({ ...q, audioTenPath: null }), false);
  } finally {
    if (old === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = old;
    await rm(root,{recursive:true,force:true});
  }
});
