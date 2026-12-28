import { cookies } from "next/headers";
import { validAccess } from "@/lib/session.cjs";
import { mediaRange } from "@/lib/mediaRange";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getCurrentAdminUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { audioSourcePath } from "@/lib/sourceFiles";

const exec = promisify(execFile);

// Old questions may only have a source. Serve the fixed game interval without
// exposing its URL or persisting any clips until an editor saves the question.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!(await getCurrentAdminUser()) && !(await currentDisplay(params.id)))
    return new Response(null, { status: 401 });
  const length = new URL(request.url).searchParams.get("seconds");
  if (!length || !["1", "3", "5", "10"].includes(length)) return new Response(null, { status: 400 });
  const q = await prisma.question.findFirst({
    where: { id: params.id, mediaType: "audio", topicCard: { published: true } },
    select: { mediaFilePath: true, audioStart: true },
  });
  if (!q?.mediaFilePath) return new Response(null, { status: 404 });
  try {
    const { stdout } = await exec(
      "ffmpeg",
      [
        "-v",
        "error",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-ss",
        (q.audioStart ?? 0).toFixed(3),
        "-i",
        audioSourcePath(q.mediaFilePath),
        "-t",
        length,
        "-map",
        "0:a:0",
        "-map_metadata",
        "-1",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "-f",
        "mp3",
        "pipe:1",
      ],
      { encoding: "buffer", timeout: 15000 },
    );
    const range = mediaRange(request, stdout.length, "audio/mpeg");
    if (range instanceof Response) return range;
    return new Response(new Uint8Array(stdout.subarray(range.start, range.end + 1)), range);
  } catch {
    return new Response(null, { status: 422 });
  }
}

async function currentDisplay(id: string) {
  const token = cookies().get("game_display")?.value;
  if (!token || token.length > 256) return false;
  const row = await prisma.teamAccess.findUnique({
    where: { id: token.split(".")[0] },
    include: { session: { select: { status: true, state: true } } },
  });
  if (
    !row ||
    row.teamId !== null ||
    !validAccess(row, token) ||
    !["active", "paused"].includes(row.session.status)
  )
    return false;
  const state = row.session.state as { question?: { id: string } | null; phase: string };
  return state.question?.id === id;
}
