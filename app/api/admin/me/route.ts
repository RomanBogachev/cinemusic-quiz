import { NextResponse } from "next/server";
import { getAdminSession, isAdminAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  return NextResponse.json({ authenticated, user: authenticated ? getAdminSession() : null });
}
