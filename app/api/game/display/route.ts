import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validAccess } from "@/lib/session.cjs";

export async function POST(request: Request) {
  if (
    request.headers.get("content-type") !== "application/json" ||
    Number(request.headers.get("content-length")) > 512
  )
    return new Response(null, { status: 400 });
  const token = (await request.json().catch(() => null))?.token;
  if (typeof token !== "string" || token.length > 256) return new Response(null, { status: 400 });
  const row = await prisma.teamAccess.findUnique({ where: { id: token.split(".")[0] } });
  if (!row || row.teamId !== null || !validAccess(row, token)) return new Response(null, { status: 403 });
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set("game_display", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    expires: row.expiresAt,
    path: "/api/audio/play/",
  });
  return response;
}
