import { NextResponse } from "next/server";

// CORS for the Flutter web build. Auth is a Bearer token (no cookies), so "*" is acceptable.
const allowed = (process.env.CORS_ORIGINS ?? "*").split(",").map((o) => o.trim());

const corsHeaders = {
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

export function proxy(request) {
  const origin = request.headers.get("origin") ?? "";
  const allowOrigin = allowed.includes("*") ? "*" : allowed.includes(origin) ? origin : null;

  const response =
    request.method === "OPTIONS" ? new NextResponse(null, { status: 204 }) : NextResponse.next();

  if (allowOrigin) response.headers.set("Access-Control-Allow-Origin", allowOrigin);
  for (const [key, value] of Object.entries(corsHeaders)) response.headers.set(key, value);
  return response;
}

export const config = { matcher: "/api/:path*" };
