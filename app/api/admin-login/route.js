import { isIP } from "node:net";
import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_SECRET_ERROR,
  COOKIE_NAME,
  createAdminSessionValue,
  getAdminCookieOptions,
  hasAdminSessionSecret,
} from "../../../lib/adminAuth";

export const runtime = "nodejs";

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();
let nextCleanup = 0;

function clientKey(request) {
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null;
  return ip && isIP(ip) ? ip : "unknown";
}

export async function POST(request) {
  const motDePasseCorrect = process.env.ADMIN_PASSWORD;

  if (!motDePasseCorrect) {
    return NextResponse.json(
      { success: false, message: "Configuration admin manquante." },
      { status: 500 },
    );
  }
  if (!hasAdminSessionSecret()) {
    return NextResponse.json(
      { success: false, message: ADMIN_SESSION_SECRET_ERROR },
      { status: 500 },
    );
  }

  const body = await request.json().catch(() => null);
  const key = clientKey(request);
  const now = Date.now();
  if (now >= nextCleanup) {
    for (const [client, entry] of failures) {
      if (now >= entry.expiresAt) failures.delete(client);
    }
    nextCleanup = now + WINDOW_MS;
  }

  const previous = failures.get(key);
  const active = previous && now < previous.expiresAt ? previous : null;
  if (active?.count >= MAX_FAILURES) {
    return NextResponse.json(
      { success: false, message: "Trop de tentatives. Réessaie plus tard." },
      {
        status: 429,
        headers: { "Retry-After": String(Math.ceil((active.expiresAt - now) / 1000)) },
      },
    );
  }

  if (body?.password !== motDePasseCorrect) {
    failures.set(key, active
      ? { ...active, count: active.count + 1 }
      : { count: 1, expiresAt: now + WINDOW_MS });
    return NextResponse.json(
      { success: false, message: "Mot de passe incorrect." },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(COOKIE_NAME, createAdminSessionValue(), getAdminCookieOptions());
  failures.delete(key);
  return response;
}
