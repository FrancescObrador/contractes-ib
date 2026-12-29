import { NextRequest, NextResponse } from "next/server";
import { isPersonPagesEnabled } from "@/config/constants";
import { safeDecodeURIComponent } from "@/lib/request-utils";

const ERROR_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "no-store",
};

function hasInvalidPathEncoding(pathname: string): boolean {
  const segments = pathname.split("/");
  for (const segment of segments) {
    if (!segment) continue;
    if (safeDecodeURIComponent(segment) === null) return true;
  }
  return false;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let rawPathname = pathname;
  try {
    rawPathname = new URL(request.url).pathname;
  } catch {
    return new NextResponse("Bad Request", { status: 400, headers: ERROR_HEADERS });
  }

  const isApi = pathname.startsWith("/api/") || rawPathname.startsWith("/api/");

  // Reject malformed percent-encoding and control chars before Next.js route matching throws 500.
  if (hasInvalidPathEncoding(rawPathname) || hasInvalidPathEncoding(pathname)) {
    return isApi
      ? NextResponse.json({ error: "URL invàlida" }, { status: 400, headers: ERROR_HEADERS })
      : new NextResponse("Bad Request", { status: 400, headers: ERROR_HEADERS });
  }

  // Short-circuit disabled BORME person routes with immediate HTTP 404 + noindex + no-store.
  const isPersonRoute =
    pathname === "/persones" ||
    pathname.startsWith("/persones/") ||
    pathname === "/api/persones" ||
    pathname.startsWith("/api/persones/");
  if (isPersonRoute && !isPersonPagesEnabled()) {
    return isApi
      ? NextResponse.json({ error: "Not found" }, { status: 404, headers: ERROR_HEADERS })
      : new NextResponse("Not Found", { status: 404, headers: ERROR_HEADERS });
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)",
  ],
};
