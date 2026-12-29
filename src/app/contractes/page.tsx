import type { Metadata } from "next";
import ContractExplorer from "./ContractExplorer";
import SharePageButton from "@/components/ui/SharePageButton";
import { fetchContracts, fetchContractsCount } from "@/lib/api";
import { parseSafePage, sanitizeSearchParam } from "@/lib/request-utils";

export const metadata: Metadata = {
  title: "Explorador de contractes",
  description:
    "Explora tots els contractes públics a les Illes Balears amb filtres per any, tipus, procediment i import.",
};

interface Props {
  searchParams: Promise<{
    year?: string | string[];
    tipus_contracte?: string | string[];
    procediment?: string | string[];
    amountMin?: string | string[];
    amountMax?: string | string[];
    nom_organ?: string | string[];
    search?: string | string[];
    page?: string | string[];
  }>;
}

export default async function ContractesPage({ searchParams }: Props) {
  const params = await searchParams;
  const initialFilters = {
    year: sanitizeSearchParam(params.year, 4),
    tipus_contracte: sanitizeSearchParam(params.tipus_contracte, 80),
    procediment: sanitizeSearchParam(params.procediment, 80),
    amountMin: sanitizeSearchParam(params.amountMin, 20),
    amountMax: sanitizeSearchParam(params.amountMax, 20),
    nom_organ: sanitizeSearchParam(params.nom_organ, 160),
    search: sanitizeSearchParam(params.search),
  };
  const initialPage = parseSafePage(params.page);
  const queryFilters = {
    year: initialFilters.year || undefined,
    tipus_contracte: initialFilters.tipus_contracte || undefined,
    procediment: initialFilters.procediment || undefined,
    amountMin: initialFilters.amountMin || undefined,
    amountMax: initialFilters.amountMax || undefined,
    nom_organ: initialFilters.nom_organ || undefined,
    search: initialFilters.search || undefined,
  };

  const [initialContracts, initialTotal] = await Promise.all([
    fetchContracts({ ...queryFilters, page: initialPage }),
    fetchContractsCount(queryFilters),
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="mb-2 flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">
          Explorador de contractes
        </h1>
        <SharePageButton className="shrink-0" />
      </div>
      <p className="text-gray-600 mb-8">
        Cerca i filtra tots els contractes públics publicats a la plataforma de
        contractació pública de les Illes Balears.
      </p>
      <ContractExplorer
        initialFilters={initialFilters}
        initialPage={initialPage}
        initialContracts={initialContracts}
        initialTotal={initialTotal}
      />
    </div>
  );
}
