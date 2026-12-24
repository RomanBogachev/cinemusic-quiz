import { randomUUID } from "node:crypto";
import path from "node:path";
import { constants, copyFile, mkdir, rename, rm } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { sourcePrefix, sourceRoot } from "@/lib/sourceFiles";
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
    if (kind === "audio") {
      const dir = sourceRoot();
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const target = path.join(dir, safeName);
      try {
        await rename(tempPath, target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
        await copyFile(tempPath, target, constants.COPYFILE_EXCL);
        await rm(tempPath);
      }
      return NextResponse.json({ path: sourcePrefix + safeName, duration });
    }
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
