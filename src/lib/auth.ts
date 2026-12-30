/**
 * Authentication helpers.
 *
 * - Passwords: scrypt with a per-user random salt (Node crypto).
 * - Sessions: stateless HMAC-SHA256 signed tokens stored in an HTTP-only
 *   cookie (see ./session.ts). Nothing is kept server-side, so sessions
 *   survive Vercel serverless cold starts and multiple instances.
 */

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from "./constants";
import { signSession, verifySessionToken } from "./session";
import type { SafeUser } from "./types";

export { SESSION_COOKIE };

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

/** Signs a session token for the user and sets the HTTP-only cookie. */
export async function issueSession(user: {
  id: string;
  email: string;
  name: string;
}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const token = await signSession({
    sub: user.id,
    email: user.email,
    name: user.name,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return token;
}

/** Clears the session cookie. The token is stateless, so nothing else to do. */
export async function destroySession(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/** Returns the logged-in user from the signed cookie, or null. */
export async function getAuthUser(): Promise<SafeUser | null> {
  const jar = await cookies();
  const payload = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!payload) return null;
  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
  };
}
