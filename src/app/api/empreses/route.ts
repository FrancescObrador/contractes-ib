import { NextRequest, NextResponse } from "next/server";
import { fetchCompanies, fetchCompaniesCount } from "@/lib/api";
import {
  DEFAULT_PAGE_SIZE,
  API_ROUTE_S_MAXAGE_SECONDS,
  API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS,
} from "@/config/constants";
import {
  csvEscape,
  parseSafePage,
  sanitizeSearchParam,
} from "@/lib/request-utils";

function toCompaniesCsv(
  rows: Awaited<ReturnType<typeof fetchCompanies>>
): string {
  const header = [
    "identificacio_adjudicatari",
    "denominacio_adjudicatari",
    "total",
    "num_contracts",
  ];
  const lines = rows.map((r) =>
    [
      r.identificacio_adjudicatari,
      r.denominacio_adjudicatari,
      r.total,
      r.num_contracts,
    ]
      .map(csvEscape)
      .join(",")
  );
  return [header.join(","), ...lines].join("\n");
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const format = searchParams.get("format");
  const rawSearch = sanitizeSearchParam(searchParams.get("search"));
  const rawCpv = sanitizeSearchParam(searchParams.get("cpv"), 80);
  const search = rawSearch.length >= 2 ? rawSearch : "";
  const cpvFilters = rawCpv
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
    .slice(0, 10);
  const includeTotal = searchParams.get("includeTotal") !== "0";
  const page = parseSafePage(searchParams.get("page"));
  const offset = (page - 1) * DEFAULT_PAGE_SIZE;

  if (format === "csv") {
    const data = await fetchCompanies(
      offset,
      DEFAULT_PAGE_SIZE,
      search || undefined,
      cpvFilters.length > 0 ? cpvFilters : undefined
    );
    const csv = toCompaniesCsv(data);
    const timestamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="empreses-${timestamp}.csv"`,
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    });
  }

  const data = await fetchCompanies(
    offset,
    DEFAULT_PAGE_SIZE,
    search || undefined,
    cpvFilters.length > 0 ? cpvFilters : undefined
  );

  if (!includeTotal) {
    return NextResponse.json(
      { data },
      {
        headers: {
          "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
        },
      }
    );
  }

  const total = await fetchCompaniesCount(
    search || undefined,
    cpvFilters.length > 0 ? cpvFilters : undefined
  );

  return NextResponse.json(
    { data, total },
    {
      headers: {
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    }
  );
}
