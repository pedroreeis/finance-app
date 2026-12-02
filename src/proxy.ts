import { NextRequest, NextResponse } from "next/server";

const publicPaths = ["/login", "/api/auth/login", "/api/health", "/api/webhooks/pluggy", "/manifest.webmanifest", "/offline"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (publicPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`)) || pathname.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(pathname)) {
    return NextResponse.next();
  }
  if (!request.cookies.get("finance_session")) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
