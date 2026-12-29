import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SharePageButton from "@/components/ui/SharePageButton";
import PersonSearchExplorer from "@/components/person/PersonSearchExplorer";
import { isPersonPagesEnabled } from "@/config/constants";
import { parseSafePage, sanitizeSearchParam } from "@/lib/request-utils";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: "Persones vinculades (BORME)",
  description:
    "Cerca de persones amb càrrecs societaris en empreses vinculades a contractació pública a les Illes Balears.",
};

interface Props {
  searchParams: Promise<{ search?: string | string[]; page?: string | string[] }>;
}

export default async function PersonesPage({ searchParams }: Props) {
  if (!isPersonPagesEnabled()) notFound();

  const params = await searchParams;
  const rawSearch = sanitizeSearchParam(params.search);
  const page = parseSafePage(params.page);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="mb-2 flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">Persones vinculades (BORME)</h1>
        <SharePageButton className="shrink-0" />
      </div>
      <p className="text-gray-600 mb-6">
        Cerca per nom de persona per veure les seves vinculacions societàries i els contractes públics de les empreses on participa.
      </p>

      <PersonSearchExplorer initialQuery={rawSearch} initialPage={page} />
    </div>
  );
}
