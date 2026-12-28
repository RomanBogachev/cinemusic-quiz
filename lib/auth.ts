import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { encodeBase64Url, signPayload, parseSessionToken } from "./session.cjs";
import { prisma } from "@/lib/prisma";

const COOKIE_NAME = "quiz_admin_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 14;

type AdminSessionPayload = {
  userId: string;
  username?: string;
  email?: string;
  exp: number;
};

export function getAdminSession() {
  return parseSessionToken(cookies().get(COOKIE_NAME)?.value);
}

export async function getCurrentAdminUser() {
  const session = getAdminSession();
  if (!session) return null;

  const user = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      username: true,
      email: true,
      name: true,
      isActive: true
    }
  });

  return user?.isActive ? user : null;
}

export async function isAdminAuthenticated() {
  return Boolean(await getCurrentAdminUser());
}

export function setAdminCookie(response: NextResponse, user: { id: string; username: string }) {
  const payload = encodeBase64Url(
    JSON.stringify({
      userId: user.id,
      username: user.username,
      exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE
    } satisfies AdminSessionPayload)
  );

  response.cookies.set(COOKIE_NAME, `${payload}.${signPayload(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE
  });
}

export function clearAdminCookie(response: NextResponse) {
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0
  });
}

export async function requireAdmin() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Требуется вход в админку" }, { status: 401 });
  }
  return null;
}
