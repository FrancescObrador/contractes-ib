import { NextRequest, NextResponse } from "next/server";
import { searchPersonsWithTotal } from "@/lib/borme";
import {
  API_ROUTE_S_MAXAGE_SECONDS,
  API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS,
  DEFAULT_PAGE_SIZE,
  isPersonPagesEnabled,
} from "@/config/constants";
import { parseSafePage, sanitizeSearchParam } from "@/lib/request-utils";

const NOINDEX_HEADER = { "X-Robots-Tag": "noindex, nofollow" };

export async function GET(request: NextRequest) {
  if (!isPersonPagesEnabled()) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { ...NOINDEX_HEADER, "Cache-Control": "no-store" } }
    );
  }

  const { searchParams } = request.nextUrl;
  const rawSearch = sanitizeSearchParam(searchParams.get("search"));
  const search = rawSearch.length >= 3 ? rawSearch : "";
  const page = parseSafePage(searchParams.get("page"), 100);
  const offset = (page - 1) * DEFAULT_PAGE_SIZE;

  if (!search) {
    return NextResponse.json(
      { data: [], total: 0 },
      {
        headers: {
          ...NOINDEX_HEADER,
          "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
        },
      }
    );
  }

  const result = await searchPersonsWithTotal(search, offset, DEFAULT_PAGE_SIZE);
  if ("unavailable" in result && result.unavailable) {
    return NextResponse.json(
      { error: "Servei temporalment no disponible", data: [], total: 0 },
      { status: 503, headers: { ...NOINDEX_HEADER, "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { data: result.data, total: result.total },
    {
      headers: {
        ...NOINDEX_HEADER,
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    }
  );
}
