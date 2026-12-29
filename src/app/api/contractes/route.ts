import { NextRequest, NextResponse } from "next/server";
import { fetchContracts, fetchContractsCount } from "@/lib/api";
import {
  API_ROUTE_S_MAXAGE_SECONDS,
  API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS,
} from "@/config/constants";
import {
  csvEscape,
  parseSafePage,
  pickFromRecord,
  sanitizeSearchParam,
} from "@/lib/request-utils";

function toContractsCsv(
  rows: Awaited<ReturnType<typeof fetchContracts>>
): string {
  const header = [
    "codi_expedient",
    "denominacio",
    "tipus_contracte",
    "procediment",
    "denominacio_adjudicatari",
    "identificacio_adjudicatari",
    "import_adjudicacio_sense",
    "import_adjudicacio_amb_iva",
    "data_adjudicacio_contracte",
    "data_formalitzacio_contracte",
    "data_publicacio_anunci",
    "nom_organ",
    "enllac_publicacio",
  ];

  const lines = rows.map((r) => {
    const publicationUrl = r.enllac_publicacio || "";
    return [
      r.codi_expedient,
      r.denominacio,
      r.tipus_contracte,
      r.procediment,
      r.denominacio_adjudicatari,
      r.identificacio_adjudicatari,
      r.import_adjudicacio_sense,
      r.import_adjudicacio_amb_iva,
      r.data_adjudicacio_contracte,
      r.data_formalitzacio_contracte,
      r.data_publicacio_anunci,
      r.nom_organ,
      publicationUrl,
    ]
      .map(csvEscape)
      .join(",");
  });

  return [header.join(","), ...lines].join("\n");
}

const SORT_MAP: Record<string, { orderBy: string; orderDir: "ASC" | "DESC" }> = {
  "date-desc": { orderBy: "date", orderDir: "DESC" },
  "date-asc": { orderBy: "date", orderDir: "ASC" },
  "amount-desc": { orderBy: "import_adjudicacio_sense", orderDir: "DESC" },
  "amount-asc": { orderBy: "import_adjudicacio_sense", orderDir: "ASC" },
};

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const format = searchParams.get("format");
  const sortKey = searchParams.get("sort") || undefined;
  const sortOpts = pickFromRecord(SORT_MAP, sortKey);
  const page = parseSafePage(searchParams.get("page"));

  const filters = {
    year: sanitizeSearchParam(searchParams.get("year"), 4) || undefined,
    tipus_contracte: sanitizeSearchParam(searchParams.get("tipus_contracte"), 80) || undefined,
    procediment: sanitizeSearchParam(searchParams.get("procediment"), 80) || undefined,
    amountMin: sanitizeSearchParam(searchParams.get("amountMin"), 20) || undefined,
    amountMax: sanitizeSearchParam(searchParams.get("amountMax"), 20) || undefined,
    nom_organ: sanitizeSearchParam(searchParams.get("nom_organ"), 160) || undefined,
    search: sanitizeSearchParam(searchParams.get("search")) || undefined,
    nif: sanitizeSearchParam(searchParams.get("nif"), 80) || undefined,
    awardee_name: sanitizeSearchParam(searchParams.get("awardee_name"), 160) || undefined,
    page,
    ...(sortOpts && { orderBy: sortOpts.orderBy, orderDir: sortOpts.orderDir }),
  };

  if (format === "csv") {
    const data = await fetchContracts(filters);
    const csv = toContractsCsv(data);
    const timestamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="contractes-${timestamp}.csv"`,
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    });
  }

  const [data, total] = await Promise.all([
    fetchContracts(filters),
    fetchContractsCount(filters),
  ]);

  return NextResponse.json(
    { data, total },
    {
      headers: {
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    }
  );
}
