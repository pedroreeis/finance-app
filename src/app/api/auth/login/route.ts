import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  isRateLimited,
  passwordHashIsConfigured,
  recordAttempt,
  SESSION_COOKIE,
  verifyPassword
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const password = String(form.get("password") || "");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  if (!passwordHashIsConfigured()) {
    return new NextResponse(null, { status: 303, headers: { Location: "/login?error=config" } });
  }
  if (isRateLimited(ip)) return new NextResponse(null, { status: 303, headers: { Location: "/login?error=blocked" } });
  const valid = await verifyPassword(password);
  recordAttempt(ip, valid);
  if (!valid) return new NextResponse(null, { status: 303, headers: { Location: "/login?error=invalid" } });
  const response = new NextResponse(null, { status: 303, headers: { Location: "/dashboard" } });
  response.cookies.set(SESSION_COOKIE, createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14
  });
  return response;
}
