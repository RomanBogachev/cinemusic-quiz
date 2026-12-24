import { mediaRange } from "@/lib/mediaRange";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { requireAdmin } from "@/lib/auth";
import { contentTypeFor } from "@/lib/files";
import { audioSourcePath, sourcePrefix, legacyPrefix } from "@/lib/sourceFiles";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params: { file } }: { params: { file: string[] } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const legacy = file.length === 2 && file[0] === "legacy";
  if (!legacy && file.length !== 1) return new Response(null, { status: 404 });
  try {
    const path = audioSourcePath((legacy ? legacyPrefix : sourcePrefix) + file[file.length - 1]);
    const handle = await open(path, "r");
    const { size } = await handle.stat();
    const range = mediaRange(request, size, contentTypeFor(path));
    if (range instanceof Response) {
      await handle.close();
      return range;
    }
    const stream = handle.createReadStream({ start: range.start, end: range.end });
    return new Response(Readable.toWeb(stream) as ReadableStream, range);
  } catch {
    return new Response(null, { status: 404 });
  }
}
