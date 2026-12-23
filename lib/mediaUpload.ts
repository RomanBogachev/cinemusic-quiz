import busboy from "busboy";
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { isAllowedExtension, type UploadKind } from "@/lib/files";
import { uploadKindSchema } from "@/lib/validation";

const MAX_UPLOAD_SIZE = 500 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_UPLOAD_SIZE + 64 * 1024;
const exec = promisify(execFile);

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

const allowedMimeTypes: Record<UploadKind, string[]> = {
  image: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  cover: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  audio: [
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/aac",
    "audio/x-aac",
    "audio/ogg",
    "audio/flac",
    "audio/x-flac",
    "audio/opus",
    "application/ogg",
    "application/octet-stream",
  ],
  video: ["video/mp4"],
};

// Limit demuxers to the expected container. Decode a short sample instead of
// trusting MIME metadata, including for files with embedded album artwork.
const formats: Record<string, string> = {
  ".jpg": "jpeg_pipe",
  ".jpeg": "jpeg_pipe",
  ".png": "png_pipe",
  ".webp": "webp_pipe",
  ".gif": "gif",
  ".mp3": "mp3",
  ".wav": "wav",
  ".m4a": "mov",
  ".aac": "aac",
  ".ogg": "ogg",
  ".flac": "flac",
  ".opus": "ogg",
  ".mp4": "mov",
};

async function inspectFile(file: string, kind: UploadKind, ext: string) {
  try {
    const { stdout } = await exec(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        formats[ext],
        "-select_streams",
        kind === "audio" ? "a:0" : "V:0",
        "-read_intervals",
        "%+#32",
        "-show_entries",
        "format=duration:frame=media_type",
        "-of",
        "json",
        file,
      ],
      { timeout: 30000 }
    );
    const result = JSON.parse(stdout);
    if (!result.frames?.length) throw new Error();
    if (kind === "image" || kind === "cover") return null;
    const duration = Number(result.format?.duration);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error();
    return kind === "audio" ? duration : null;
  } catch {
    throw new UploadError("Не удалось прочитать файл. Проверьте его формат и содержимое.");
  }
}

export async function readMediaUpload(request: Request, tempPath: string) {
  const tooLarge = new UploadError("Файл слишком большой. Максимум 500 МиБ.", 413);
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_SIZE) throw tooLarge;
  const contentType = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data;/i.test(contentType)) throw new UploadError("Ожидается файл");

  const malformed = new UploadError("Передайте один файл и тип загрузки");
  let parser;
  try {
    parser = busboy({
      headers: { "content-type": contentType },
      limits: { fileSize: MAX_UPLOAD_SIZE + 1, files: 1, fields: 1, fieldSize: 32, parts: 3 },
    });
  } catch {
    throw malformed;
  }

  let kindField = "";
  let fileName = "";
  let mime = "";
  let failure: UploadError | undefined;
  let writing: Promise<void> | undefined;
  parser.on("field", (name, value) => {
    if (name === "kind") kindField = value;
  });
  parser.on("file", (name, stream, info) => {
    if (name !== "file") {
      stream.resume();
      return;
    }
    fileName = info.filename;
    mime = info.mimeType;
    stream.on("limit", () => {
      failure = tooLarge;
    });
    writing = pipeline(stream, createWriteStream(tempPath, { flags: "wx" })).catch(() => {
      failure ??= new UploadError("Загрузка прервана. Попробуйте ещё раз.");
      parser.destroy(failure);
    });
  });
  parser.on("filesLimit", () => {
    failure = malformed;
  });
  parser.on("fieldsLimit", () => {
    failure = malformed;
  });

  let bytes = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, done) {
      bytes += chunk.length;
      done(bytes > MAX_REQUEST_SIZE ? tooLarge : null, chunk);
    },
  });
  try {
    const input = Readable.fromWeb(request.body as import("node:stream/web").ReadableStream<Uint8Array>);
    await pipeline(input, limiter, parser, { signal: request.signal });
  } catch (error) {
    throw error instanceof UploadError ? error : malformed;
  } finally {
    await writing;
  }
  if (failure) throw failure;
  const parsed = uploadKindSchema.safeParse(kindField);
  if (!parsed.success || !fileName) throw malformed;
  const kind = parsed.data;
  if (!allowedMimeTypes[kind].includes(mime) || !isAllowedExtension(kind, fileName)) {
    throw new UploadError("Недопустимый формат файла");
  }
  const ext = path.extname(fileName).toLowerCase();
  const duration = await inspectFile(tempPath, kind, ext);
  return { kind, ext, duration };
}
