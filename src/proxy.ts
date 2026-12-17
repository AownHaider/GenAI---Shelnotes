import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * The owner dashboard and its metrics API expose every study and creator email,
 * so they sit behind HTTP Basic auth (user "owner", password from
 * SHELFNOTES_OWNER_PASSWORD). With no password set they are closed (404).
 */
export function proxy(request: NextRequest) {
  const password = process.env.SHELFNOTES_OWNER_PASSWORD;
  if (!password) return new NextResponse("Not found", { status: 404 });
  const header = request.headers.get("authorization") ?? "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const decoded = atob(encoded);
    const sep = decoded.indexOf(":");
    if (sep > 0 && decoded.slice(0, sep) === "owner" && safeEqual(decoded.slice(sep + 1), password)) return NextResponse.next();
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="ShelfNotes owner", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export const config = { matcher: ["/owner/:path*", "/api/owner/:path*"] };
