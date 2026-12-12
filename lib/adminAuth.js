import crypto from "node:crypto";

const COOKIE_NAME = "konect_admin_session";
const MAX_AGE_SECONDS = 60 * 60 * 8;
export const ADMIN_SESSION_SECRET_ERROR =
  "ADMIN_SESSION_SECRET est obligatoire et doit être différent de ADMIN_PASSWORD.";

export function hasAdminSessionSecret() {
  return Boolean(getSecret());
}

function getSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return secret?.trim() && secret !== process.env.ADMIN_PASSWORD ? secret : undefined;
}

export function createAdminSessionValue() {
  const secret = getSecret();

  if (!secret) {
    throw new Error(ADMIN_SESSION_SECRET_ERROR);
  }

  const payload = {
    role: "admin",
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

export function verifyAdminSessionValue(value) {
  const secret = getSecret();

  if (typeof value !== "string" || !secret) {
    return false;
  }

  const [encodedPayload, signature, extra] = value.split(".");
  if (!encodedPayload || !signature || extra !== undefined) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const provided = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    return payload.role === "admin" && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function getAdminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  };
}

export { COOKIE_NAME };
