import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getPersonAwardeeTargets, loadPersonProfile } from "@/lib/borme";
import { fetchContractsByAwardeesSummary } from "@/lib/api";
import { isPersonPagesEnabled } from "@/config/constants";
import {
  MAX_NIFS,
  MAX_NIF_WINDOWS,
  firstParam,
  safeDecodeURIComponent,
  sanitizeSearchParam,
} from "@/lib/request-utils";
import { formatCompactNumber, formatDate, formatNumber } from "@/lib/utils";
import { formatPersonDisplayName } from "@/lib/person-utils";
import { safeJsonLd } from "@/lib/seo/jsonld";
import {
  buildEntityBreadcrumbJsonLd,
  buildEntityJsonLdGraph,
  buildEntityMetadata,
  buildEntityPrimaryJsonLd,
} from "@/lib/seo/entity-seo";
import StatCard from "@/components/ui/StatCard";
import SharePageButton from "@/components/ui/SharePageButton";
import PersonContractsExplorer from "@/components/person/PersonContractsExplorer";
import { buildCompanyHref } from "@/lib/company-identity";

export const revalidate = 21600;

interface Props {
  params: Promise<{ name: string }>;
  searchParams: Promise<{
    date_from?: string | string[];
    date_to?: string | string[];
    nifs?: string | string[];
    nif_windows?: string | string[];
    nom_organ?: string | string[];
  }>;
}

const getPersonProfile = cache(async (name: string) => loadPersonProfile(name));
const getContractsSummary = cache(async (nifs: string[]) =>
  fetchContractsByAwardeesSummary({ nifs })
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!isPersonPagesEnabled()) {
    return { title: "No trobat", robots: { index: false, follow: false } };
  }

  const { name } = await params;
  const decodedName = safeDecodeURIComponent(name);
  if (!decodedName) {
    return { title: "No trobat", robots: { index: false, follow: false } };
  }
  const profile = await getPersonProfile(decodedName);
  if (!profile) {
    return { title: "No trobat", robots: { index: false, follow: false } };
  }

  const displayName = formatPersonDisplayName(profile.person_name);
  const bormeName = profile.person_name;

  const targets = getPersonAwardeeTargets(profile);
  const contractsSummary =
    targets.nifs.length > 0
      ? await getContractsSummary(targets.nifs)
      : { total: 0, totalAmount: 0 };

  const description = `${displayName}: ${formatNumber(profile.num_companies)} empreses vinculades, ${formatNumber(contractsSummary.total)} contractes públics (${formatCompactNumber(contractsSummary.totalAmount)}). Informació societària del BORME i contractes públics a les Illes Balears.`;

  const entityPath = `/persones/${encodeURIComponent(bormeName)}`;
  return buildEntityMetadata({
    title: displayName,
    description,
    path: entityPath,
    imagePath: `${entityPath}/opengraph-image`,
    imageAlt: `Perfil de contractació pública de ${displayName}`,
    keywords: [
      displayName,
      bormeName,
      `${displayName} contractes`,
      `${displayName} empreses`,
      "BORME",
      "contractació pública Illes Balears",
    ],
    openGraphType: "profile",
    noindex: true,
  });
}

export default async function PersonDetailPage({ params, searchParams }: Props) {
  if (!isPersonPagesEnabled()) notFound();

  const { name } = await params;
  const query = await searchParams;
  const decodedName = safeDecodeURIComponent(name);
  if (!decodedName) notFound();
  const profile = await getPersonProfile(decodedName);

  if (!profile) notFound();

  const displayName = formatPersonDisplayName(profile.person_name);
  const personNameForHref = profile.person_name;
  const targets = getPersonAwardeeTargets(profile);
  const allowedNifs = new Set(targets.nifs.map((n) => n.trim().toUpperCase()));
  const contractsSummary =
    targets.nifs.length > 0
      ? await getContractsSummary(targets.nifs)
      : { total: 0, totalAmount: 0 };
  const activeCompanies = profile.companies.filter((c) => c.active_spans > 0).length;

  const rawDateFrom = firstParam(query?.date_from).trim();
  const rawDateTo = firstParam(query?.date_to).trim();
  const safeDateFrom = /^\d{4}-\d{2}-\d{2}$/.test(rawDateFrom) ? rawDateFrom : "";
  const safeDateTo = /^\d{4}-\d{2}-\d{2}$/.test(rawDateTo) ? rawDateTo : "";
  const safeNomOrgan = sanitizeSearchParam(query?.nom_organ, 160);
  // Strictly intersect caller-supplied NIFs with the person's verified BORME targets.
  const rawNifsParam = firstParam(query?.nifs).trim();
  const hasScopedNifsParam = Boolean(rawNifsParam);
  const scopedNifs = Array.from(
    new Set(
      rawNifsParam
        .slice(0, 2048)
        .split(",")
        .map((nif) => nif.trim().toUpperCase())
        .filter((nif) => /^[A-Z0-9]{8,12}$/.test(nif) && allowedNifs.has(nif))
    )
  ).slice(0, MAX_NIFS);
  const rawNifWindows = firstParam(query?.nif_windows).trim();
  const requestedNifWindows = rawNifWindows
    .slice(0, 4096)
    .split(";")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .slice(0, MAX_NIF_WINDOWS)
    .map((chunk) => {
      const [nifRaw, fromRaw, toRaw] = chunk.split(",");
      const nif = (nifRaw || "").trim().toUpperCase();
      const from = (fromRaw || "").trim();
      const to = (toRaw || "").trim();
      return {
        nif,
        dateFrom: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : undefined,
        dateTo: /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : undefined,
      };
    })
    .filter((item) => /^[A-Z0-9]{8,12}$/.test(item.nif) && allowedNifs.has(item.nif));

  const hasRejectedWindowsOnly = Boolean(rawNifWindows) && requestedNifWindows.length === 0;
  const effectiveNifs = hasRejectedWindowsOnly
    ? []
    : hasScopedNifsParam
      ? scopedNifs
      : Array.from(allowedNifs).slice(0, MAX_NIFS);
  const effectiveNifWindows =
    requestedNifWindows.length > 0 ? requestedNifWindows : undefined;
  const explorerScopeKey = [
    personNameForHref,
    safeNomOrgan,
    safeDateFrom,
    safeDateTo,
    effectiveNifWindows ? effectiveNifWindows.map((w) => `${w.nif},${w.dateFrom || ""},${w.dateTo || ""}`).join(";") : "",
    effectiveNifs.join(","),
  ].join("|");
  const isScoped =
    hasScopedNifsParam ||
    hasRejectedWindowsOnly ||
    Boolean(safeDateFrom || safeDateTo || safeNomOrgan || effectiveNifWindows);
  const scopedContractsSummary =
    effectiveNifs.length > 0 && isScoped
      ? await fetchContractsByAwardeesSummary({
          nifs: effectiveNifs,
          nom_organ: safeNomOrgan || undefined,
          dateFrom: safeDateFrom || undefined,
          dateTo: safeDateTo || undefined,
          nifDateWindows: effectiveNifWindows,
        })
      : { total: 0, totalAmount: 0 };
  const displayedSummary = isScoped
    ? scopedContractsSummary
    : contractsSummary;

  const personPath = `/persones/${encodeURIComponent(profile.person_name)}`;
  const personDescription = `${displayName}: vinculacions societàries i contractes públics a les Illes Balears.`;
  const jsonLd = buildEntityJsonLdGraph(
    buildEntityPrimaryJsonLd({
      schemaType: "Person",
      name: displayName,
      alternateName: profile.person_name,
      path: personPath,
      description: personDescription,
    }),
    buildEntityBreadcrumbJsonLd([
      { name: "Inici", path: "/" },
      { name: "Persones", path: "/persones" },
      { name: displayName },
    ])
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <Link href="/" className="text-sm text-gray-500 hover:text-gray-900 mb-4 inline-block">
        &larr; Tornar a inici
      </Link>

      <div className="mb-1 flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">{displayName}</h1>
        <SharePageButton className="shrink-0" />
      </div>
      <p className="text-sm text-gray-500 mb-1">
        Nom al registre: <span className="font-medium text-gray-700">{profile.person_name}</span>
      </p>
      <p className="text-gray-600 mb-8">
        Vinculacions societàries extretes del BORME. Primer es mostra la informació legal i després els contractes públics de les empreses vinculades.
      </p>

      <section className="mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard title="Empreses vinculades" value={formatNumber(profile.num_companies)} compact />
        <StatCard title="Empreses amb contractes públics" value={formatNumber(profile.num_companies_with_nif)} compact />
        <StatCard title="Empreses amb càrrecs actius" value={formatNumber(activeCompanies)} compact />
        <StatCard
          title="Potencials Contractes vinculats"
          titleTooltip="Import màxim potencial: inclou tots els contractes de les empreses vinculades sense filtrar pels períodes actius del càrrec. El filtratge temporal arribarà aviat."
          value={formatNumber(contractsSummary.total)}
          subtitle={`Import total: ${formatCompactNumber(contractsSummary.totalAmount)}`}
          compact
        />
      </section>

      <section className="mb-8">
        <h2 className="text-2xl font-bold text-gray-900 mb-3">Vinculacions legals (BORME)</h2>
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-[920px] w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Empresa</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">NIF</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Relacions</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Primer alta</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Fi darrer càrrec</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Estat</th>
                </tr>
              </thead>
              <tbody>
                {profile.companies.map((company) => {
                  const relationTypes = Array.from(new Set(company.roles.map((r) => r.relation_type))).join(", ");
                  const label = company.company_name_matched || company.company_name_borme;
                  return (
                    <tr
                      key={`${company.company_name_borme}-${company.nif || "no-nif"}`}
                      className="border-b border-gray-100 last:border-b-0"
                    >
                      <td className="py-3 px-4 text-gray-900">
                        {company.nif ? (
                          <Link
                            href={buildCompanyHref(company.nif, label)}
                            className="hover:underline"
                          >
                            {label}
                          </Link>
                        ) : (
                          label
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-gray-700">{company.nif || "—"}</td>
                      <td className="py-3 px-4 text-gray-700">{relationTypes || "—"}</td>
                      <td className="py-3 px-4 text-gray-700">{formatDate(company.first_date_start)}</td>
                      <td className="py-3 px-4 text-gray-700">
                        {company.last_date_end ? formatDate(company.last_date_end) : "—"}
                      </td>
                      <td className="py-3 px-4 text-gray-700">
                        {company.active_spans > 0 ? "Actiu" : "Històric"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="contractes">
        <PersonContractsExplorer
          key={explorerScopeKey}
          personName={profile.person_name}
          personNifs={effectiveNifs}
          initialContracts={[]}
          initialTotalContracts={displayedSummary.total}
          initialTotalAmount={displayedSummary.totalAmount}
          hasNifTargets={effectiveNifs.length > 0}
          initialOrganFilter={safeNomOrgan}
          initialDateFrom={safeDateFrom}
          initialDateTo={safeDateTo}
          initialNifWindows={
            effectiveNifWindows
              ? effectiveNifWindows.map((w) => `${w.nif},${w.dateFrom || ""},${w.dateTo || ""}`).join(";")
              : ""
          }
        />
      </section>
    </div>
  );
}
