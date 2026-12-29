import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import CompetitionCard from "@/components/ui/CompetitionCard";
import {
  fetchCompetition,
  fetchCompanyDetail,
  fetchCompanyContracts,
  fetchCompanyContractsCount,
  fetchCompanyLastAwardDate,
  fetchCompanyTopOrgans,
} from "@/lib/api";
import {
  formatNumber,
  formatCompactNumber,
} from "@/lib/utils";
import { safeJsonLd } from "@/lib/seo/jsonld";
import {
  buildEntityBreadcrumbJsonLd,
  buildEntityJsonLdGraph,
  buildEntityMetadata,
  buildEntityPrimaryJsonLd,
} from "@/lib/seo/entity-seo";
import StatCard from "@/components/ui/StatCard";
import { YearlyTrendChartLazy } from "@/components/charts/LazyCharts";
import CompanyContractsExplorer from "@/components/company/CompanyContractsExplorer";
import SharePageButton from "@/components/ui/SharePageButton";
import CompanyCounterpartyTable from "@/components/company/CompanyCounterpartyTable";
import BormeSummaryCard from "@/components/company/BormeSummaryCard";
import { loadAdminHistory } from "@/lib/borme";
import { isPersonPagesEnabled } from "@/config/constants";
import { safeDecodeURIComponent } from "@/lib/request-utils";
import { buildCompanyHref, isLegalEntityId, isMaskedCompanyId } from "@/lib/company-identity";

export const revalidate = 21600;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ name?: string | string[] }>;
}

const getCompanyDetail = cache(async (id: string, companyName?: string) =>
  fetchCompanyDetail(id, companyName)
);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const name = [(await searchParams).name].flat()[0];
  const decodedId = safeDecodeURIComponent(id);
  if (!decodedId) {
    return { title: "No trobat", robots: { index: false, follow: false } };
  }
  const { company } = await getCompanyDetail(decodedId, name);
  const totalContracts = parseInt(company?.num_contracts || "0", 10);
  if (!company || totalContracts <= 0) {
    return { title: "Empresa no trobada", robots: { index: false, follow: false } };
  }
  const companyName = company.denominacio_adjudicatari || decodedId;
  const canonicalCompanyId = company.identificacio_adjudicatari || decodedId;
  const totalAmount = parseFloat(company.total || "0");
  const description = `${formatCompactNumber(totalAmount)} adjudicats en ${formatNumber(
    totalContracts
  )} contractes públics a ${companyName}.`;

  const entityPath = `/empreses/${encodeURIComponent(canonicalCompanyId)}`;
  return buildEntityMetadata({
    title: companyName,
    description,
    path: buildCompanyHref(canonicalCompanyId, companyName),
    // The image route only serves full legal-entity IDs.
    imagePath: isMaskedCompanyId(canonicalCompanyId) || !isLegalEntityId(canonicalCompanyId)
      ? "/opengraph-image"
      : `${entityPath}/opengraph-image`,
    imageAlt: `Resum de contractació pública de ${companyName}`,
    keywords: [
      companyName,
      decodedId,
      `${companyName} contractes`,
      "contractació pública Illes Balears",
    ],
    openGraphType: "article",
    noindex: !isLegalEntityId(canonicalCompanyId),
  });
}

export default async function CompanyDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const name = [(await searchParams).name].flat()[0];
  const decodedId = safeDecodeURIComponent(id);
  if (!decodedId) notFound();

  const [{ company, yearly }, contracts, contractsCount, topOrgans, lastAwardDate, competition] = await Promise.all([
    getCompanyDetail(decodedId, name),
    fetchCompanyContracts(decodedId, name, 0, 50),
    fetchCompanyContractsCount(decodedId, name),
    fetchCompanyTopOrgans(decodedId, name, 10),
    fetchCompanyLastAwardDate(decodedId, name),
    fetchCompetition({ id: decodedId, name }),
  ]);

  if (contractsCount === 0) notFound();

  const isLegal = isLegalEntityId(decodedId);
  const adminHistory = isPersonPagesEnabled() && isLegal ? await loadAdminHistory(decodedId) : null;
  const hasBormeData = Boolean(adminHistory && adminHistory.spans.length > 0);

  const totalAmount = parseFloat(company.total);
  const numContracts = parseInt(company.num_contracts, 10);
  const currentYear = new Date().getFullYear();
  const currentYearRow = yearly.find((row) => parseInt(row.year, 10) === currentYear);
  const currentYearContracts = currentYearRow ? parseInt(currentYearRow.num_contracts, 10) || 0 : 0;
  const currentYearAmount = currentYearRow ? parseFloat(currentYearRow.total) || 0 : 0;
  const currentYearContractsSubtitle = currentYearRow
    ? `Total històric: ${formatNumber(numContracts)}`
    : `Sense dades ${currentYear}. Total històric: ${formatNumber(numContracts)}`;
  const currentYearAmountSubtitle = currentYearRow
    ? `Total històric: ${formatCompactNumber(totalAmount)}`
    : `Sense dades ${currentYear}. Total històric: ${formatCompactNumber(totalAmount)}`;
  const entityPath = buildCompanyHref(company.identificacio_adjudicatari, company.denominacio_adjudicatari);
  const companyDescription = `${formatCompactNumber(totalAmount)} adjudicats en ${formatNumber(numContracts)} contractes públics a ${company.denominacio_adjudicatari}.`;
  const jsonLd = buildEntityJsonLdGraph(
    buildEntityPrimaryJsonLd({
      schemaType: "Organization",
      name: company.denominacio_adjudicatari,
      path: entityPath,
      description: companyDescription,
      extraFields: {
        identifier: company.identificacio_adjudicatari,
      },
    }),
    buildEntityBreadcrumbJsonLd([
      { name: "Inici", path: "/" },
      { name: "Empreses", path: "/empreses" },
      { name: company.denominacio_adjudicatari },
    ])
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {isLegal && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      )}

      <Link
        href="/empreses"
        className="text-sm text-gray-500 hover:text-gray-900 mb-4 inline-block"
      >
        &larr; Tornar a empreses
      </Link>

      <div className="mb-1 flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">
          {company.denominacio_adjudicatari}
        </h1>
        <SharePageButton className="shrink-0" />
      </div>
      <p className="text-gray-500 font-mono mb-8">
        NIF: {company.identificacio_adjudicatari}
      </p>

      <section
        className={`mb-10 ${
          hasBormeData
            ? "grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
            : "flex justify-center"
        }`}
      >
        <div className={`${hasBormeData ? "xl:col-span-7" : "w-full xl:max-w-4xl"}`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatCard
              title={`Import adjudicat ${currentYear}`}
              value={formatCompactNumber(currentYearAmount)}
              subtitle={currentYearAmountSubtitle}
              compact
            />
            <StatCard
              title={`Contractes ${currentYear}`}
              value={formatNumber(currentYearContracts)}
              subtitle={currentYearContractsSubtitle}
              compact
            />
            <CompetitionCard data={competition} compact />
          </div>

          <div className="mt-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-3">Evolució anual</h2>
            <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4">
              {yearly.length > 0 ? (
                <YearlyTrendChartLazy data={yearly} />
              ) : (
                <p className="text-sm text-gray-500">No hi ha prou dades anuals per mostrar la gràfica.</p>
              )}
            </div>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-4">
          {hasBormeData && (
            <BormeSummaryCard
              spans={adminHistory?.spans || []}
              matchedName={adminHistory?.matched_name || ""}
              compact
            />
          )}
        </div>
      </section>

      {/* Counterparties */}
      {topOrgans.length > 0 && (
        <CompanyCounterpartyTable
          rows={topOrgans}
          companyTotalAmount={totalAmount}
          lastAwardDate={lastAwardDate}
        />
      )}

      {/* Full contracts with pagination */}
      <section>
        <CompanyContractsExplorer
          nif={company.identificacio_adjudicatari}
          awardeeName={company.denominacio_adjudicatari}
          initialContracts={contracts}
          totalContracts={contractsCount}
        />
      </section>
    </div>
  );
}
