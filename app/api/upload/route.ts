import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, rename, rm } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { ensureUploadDir, publicUploadPath, uploadRoot } from "@/lib/files";
import { readMediaUpload, UploadError } from "@/lib/mediaUpload";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const root = uploadRoot();
  const tempPath = path.join(root, `.upload-${randomUUID()}`);
  try {
    await mkdir(root, { recursive: true });
    const { kind, ext, duration } = await readMediaUpload(request, tempPath);
    const safeName = `${Date.now()}-${randomUUID()}${ext}`;
    const dir = await ensureUploadDir(kind);
    await rename(tempPath, path.join(dir, safeName));
    return NextResponse.json({ path: publicUploadPath(kind, safeName), duration });
  } catch (error) {
    await rm(tempPath, { force: true });
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Не удалось записать файл" }, { status: 500 });
  }
}
