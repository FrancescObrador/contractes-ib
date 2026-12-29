import { NextRequest, NextResponse } from "next/server";
import { fetchContractsByAwardees, fetchContractsByAwardeesSummary } from "@/lib/api";
import { getPersonAwardeeTargets, loadPersonProfile } from "@/lib/borme";
import {
  API_ROUTE_S_MAXAGE_SECONDS,
  API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS,
  isPersonPagesEnabled,
} from "@/config/constants";
import {
  MAX_NIFS,
  MAX_NIF_WINDOWS,
  parseSafePage,
  pickFromRecord,
  safeDecodeURIComponent,
  sanitizeSearchParam,
} from "@/lib/request-utils";

const NOINDEX_HEADER = { "X-Robots-Tag": "noindex, nofollow" };

const SORT_MAP: Record<string, { orderBy: string; orderDir: "ASC" | "DESC" }> = {
  "date-desc": {
    orderBy: "coalesce(data_adjudicacio_contracte, data_formalitzacio_contracte, data_publicacio_anunci)",
    orderDir: "DESC",
  },
  "date-asc": {
    orderBy: "coalesce(data_adjudicacio_contracte, data_formalitzacio_contracte, data_publicacio_anunci)",
    orderDir: "ASC",
  },
  "amount-desc": { orderBy: "import_adjudicacio_sense::number", orderDir: "DESC" },
  "amount-asc": { orderBy: "import_adjudicacio_sense::number", orderDir: "ASC" },
};

interface Props {
  params: Promise<{ name: string }>;
}

function parseNifWindowsParam(raw: string, allowedNifs: Set<string>) {
  return raw
    .slice(0, 4096)
    .split(";")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .slice(0, MAX_NIF_WINDOWS)
    .map((chunk) => {
      const [nifRaw, fromRaw, toRaw] = chunk.split(",");
      const nif = (nifRaw || "").trim().toUpperCase();
      const dateFrom = (fromRaw || "").trim();
      const dateTo = (toRaw || "").trim();
      return {
        nif,
        dateFrom: /^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ? dateFrom : undefined,
        dateTo: /^\d{4}-\d{2}-\d{2}$/.test(dateTo) ? dateTo : undefined,
      };
    })
    .filter((item) => /^[A-Z0-9]{8,12}$/.test(item.nif) && allowedNifs.has(item.nif));
}

export async function GET(request: NextRequest, { params }: Props) {
  if (!isPersonPagesEnabled()) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { ...NOINDEX_HEADER, "Cache-Control": "no-store" } }
    );
  }

  const { name } = await params;
  const decodedName = safeDecodeURIComponent(name);
  if (!decodedName) {
    return NextResponse.json(
      { error: "Paràmetre invàlid" },
      { status: 400, headers: { ...NOINDEX_HEADER, "Cache-Control": "no-store" } }
    );
  }

  // Always resolve the person profile first so caller-supplied NIFs can never bypass scoping.
  const personProfile = await loadPersonProfile(decodedName);
  if (!personProfile) {
    return NextResponse.json(
      { data: [], total: 0 },
      { status: 404, headers: { ...NOINDEX_HEADER, "Cache-Control": "no-store" } }
    );
  }
  const targets = getPersonAwardeeTargets(personProfile);
  const allowedNifs = new Set(targets.nifs.map((n) => n.trim().toUpperCase()));

  const { searchParams } = request.nextUrl;
  const sortKey = searchParams.get("sort") || "date-desc";
  const sortOpts = pickFromRecord(SORT_MAP, sortKey) || SORT_MAP["date-desc"];
  const page = parseSafePage(searchParams.get("page"));
  const nomOrgan = sanitizeSearchParam(searchParams.get("nom_organ"), 160) || undefined;
  const dateFrom = (searchParams.get("date_from") || "").trim();
  const dateTo = (searchParams.get("date_to") || "").trim();
  const safeDateFrom = /^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ? dateFrom : undefined;
  const safeDateTo = /^\d{4}-\d{2}-\d{2}$/.test(dateTo) ? dateTo : undefined;
  const nifWindowsParam = (searchParams.get("nif_windows") || "").trim();
  const nifDateWindows = parseNifWindowsParam(nifWindowsParam, allowedNifs);
  const nifsParam = (searchParams.get("nifs") || "").trim();

  const requestedNifs = Array.from(
    new Set(
      nifsParam
        .slice(0, 2048)
        .split(",")
        .map((v) => v.trim().toUpperCase())
        .filter((v) => /^[A-Z0-9]{8,12}$/.test(v) && allowedNifs.has(v))
    )
  ).slice(0, MAX_NIFS);
  const nifs = nifsParam
    ? requestedNifs
    : Array.from(allowedNifs).slice(0, MAX_NIFS);

  // Fail closed when caller requested nif_windows but none belonged to this person.
  if (nifs.length === 0 || (nifWindowsParam && nifDateWindows.length === 0)) {
    return NextResponse.json(
      { data: [], total: 0, totalAmount: 0 },
      {
        headers: {
          ...NOINDEX_HEADER,
          "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
        },
      }
    );
  }

  const [data, summary] = await Promise.all([
    fetchContractsByAwardees({
      nifs,
      page,
      orderBy: sortOpts.orderBy,
      orderDir: sortOpts.orderDir,
      nom_organ: nomOrgan,
      dateFrom: safeDateFrom,
      dateTo: safeDateTo,
      nifDateWindows,
    }),
    fetchContractsByAwardeesSummary({
      nifs,
      nom_organ: nomOrgan,
      dateFrom: safeDateFrom,
      dateTo: safeDateTo,
      nifDateWindows,
    }),
  ]);

  return NextResponse.json(
    { data, total: summary.total, totalAmount: summary.totalAmount },
    {
      headers: {
        ...NOINDEX_HEADER,
        "Cache-Control": `public, s-maxage=${API_ROUTE_S_MAXAGE_SECONDS}, stale-while-revalidate=${API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    }
  );
}
