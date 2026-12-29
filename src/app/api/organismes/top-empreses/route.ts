import { NextRequest, NextResponse } from "next/server";
import { fetchOrganTopCompanies } from "@/lib/api";
import {
  API_ROUTE_S_MAXAGE_SECONDS,
  API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS,
} from "@/config/constants";
import { parseSafeLimit, sanitizeSearchParam } from "@/lib/request-utils";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const organ = sanitizeSearchParam(searchParams.get("organ"), 160);
  const limit = parseSafeLimit(searchParams.get("limit"), 10, 50);

  if (!organ) {
    return NextResponse.json({ data: [] }, { status: 400 });
  }

  const data = await fetchOrganTopCompanies(organ, limit);

  return NextResponse.json(
    { data },
    {
      headers: {
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    }
  );
}
