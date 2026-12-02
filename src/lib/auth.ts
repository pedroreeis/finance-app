import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { isValidPasswordHash, normalizePasswordHash } from "@/lib/password";

export const SESSION_COOKIE = "finance_session";
const SESSION_SECONDS = 60 * 60 * 24 * 14;

function secret() {
  const value = process.env.SESSION_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET não configurado");
  return "development-only-change-me-at-least-32-characters";
}

function signature(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(now = Date.now()) {
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(now / 1000) + SESSION_SECONDS })
  ).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function verifySessionToken(token?: string | null) {
  if (!token) return false;
  const [payload, provided] = token.split(".");
  if (!payload || !provided) return false;
  const expected = signature(payload);
  if (
    expected.length !== provided.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
  )
    return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { exp: number };
    return data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export async function isAuthenticated() {
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requireAuth() {
  if (!(await isAuthenticated())) redirect("/login");
}

export async function verifyPassword(password: string) {
  const hash = normalizePasswordHash(process.env.APP_PASSWORD_HASH);
  if (!isValidPasswordHash(hash)) return false;
  return bcrypt.compare(password, hash);
}

export function passwordHashIsConfigured() {
  return isValidPasswordHash(normalizePasswordHash(process.env.APP_PASSWORD_HASH));
}

export function ipKey(ip: string) {
  return createHash("sha256").update(`${secret()}:${ip}`).digest("hex");
}

export function isRateLimited(ip: string) {
  const db = getDb();
  const key = ipKey(ip);
  db.prepare("DELETE FROM login_attempts WHERE attempted_at < datetime('now','-1 day')").run();
  const result = db
    .prepare(
      "SELECT COUNT(*) count FROM login_attempts WHERE ip_hash=? AND success=0 AND attempted_at >= datetime('now','-15 minutes')"
    )
    .get(key) as { count: number };
  return result.count >= 5;
}

export function recordAttempt(ip: string, success: boolean) {
  getDb()
    .prepare("INSERT INTO login_attempts (ip_hash,success) VALUES (?,?)")
    .run(ipKey(ip), success ? 1 : 0);
}
