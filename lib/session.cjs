const { createHmac, timingSafeEqual } = require("node:crypto");
function sessionSecret() {
  return (
    process.env.ADMIN_SESSION_SECRET ??
    process.env.ADMIN_PASSWORD ??
    "local-dev-admin-session-secret-change-me"
  );
}

function encodeBase64Url(value) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decodeBase64Url(value) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function signPayload(payload) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function parseSessionToken(token) {
  if (!token) return null;

  const [payload, signature] = token.split(".");
  if (!payload || !signature || !safeEqual(signature, signPayload(payload))) {
    return null;
  }

  try {
    const parsed = JSON.parse(decodeBase64Url(payload));
    if (!parsed.userId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function gameConfigured() {
  const key = sessionSecret();
  return Boolean(key && key !== "local-dev-admin-session-secret-change-me");
}
function accessToken(access) {
  const key = sessionSecret();
  if (!gameConfigured()) throw Error("Set ADMIN_SESSION_SECRET");
  return (
    access.id +
    "." +
    createHmac("sha256", key)
      .update(
        JSON.stringify([
          "team-game",
          access.id,
          access.sessionId,
          access.teamId,
          access.secret,
          access.expiresAt.getTime(),
        ]),
      )
      .digest("base64url")
  );
}
function validAccess(access, token) {
  return (
    gameConfigured() &&
    !!access &&
    !access.revoked &&
    access.expiresAt > new Date() &&
    safeEqual(accessToken(access), token)
  );
}
module.exports = {
  gameConfigured,
  encodeBase64Url,
  signPayload,
  parseSessionToken,
  accessToken,
  validAccess,
};
