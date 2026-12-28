import type { TeamAccess } from "@prisma/client";
export function encodeBase64Url(value: string): string;
export function signPayload(payload: string): string;
export function parseSessionToken(
  token?: string,
): { userId: string; username?: string; email?: string; exp: number } | null;
export function validAccess(access: TeamAccess | null, token: string): boolean;
