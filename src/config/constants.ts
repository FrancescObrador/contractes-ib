export const CAIB_CSV_URL =
  "https://intranet.caib.es/opendatacataleg/files/dataset/transparencia/TRA__contractes_publics_ca.csv";

export const CAIB_DATASET_URL =
  "https://intranet.caib.es/opendatacataleg/dataset/c992354b-7546-4280-a144-6211f6ecfed4";

// Data source is updated quarterly; 6h cache is fine for production.
export const REVALIDATE_SECONDS = 21600; // 6 hours cache
export const API_ROUTE_S_MAXAGE_SECONDS = 21600; // 6 hours CDN cache
export const API_ROUTE_STALE_WHILE_REVALIDATE_SECONDS = 86400; // 24 hours

export const DEFAULT_PAGE_SIZE = 50;

export const MINOR_CONTRACT_THRESHOLD = 15000;

// Values as they appear in the CAIB data (including the odd "´"): an option that
// is not in the data returns no results.
export const CONTRACT_TYPES = [
  "Serveis",
  "Subministraments",
  "Obres",
  "Privat",
  "Gestió de serveis públics",
  "Patrimonial",
  "Administratiu especial",
  "Concessió d´obres públiques",
  "Altres",
] as const;

export const PROCEDURE_TYPES = [
  "Contracte menor",
  "Obert",
  "Obert simplificat",
  "Negociat sense publicitat",
  "Derivat d´acord marc",
  "Restringit",
  "Negociat amb publicitat",
  "Licitació amb negociació",
  "Concurs de projectes",
  "Diàleg competitiu",
  "Altres",
] as const;

export const SITE_NAME = "contractes.ib";
export const SITE_DESCRIPTION =
  "Contractació pública a les Illes Balears: cercador de contractes públics i anàlisi d'adjudicacions per empreses, organismes i persones.";
export const SITE_URL = "https://contractes-ib.vercel.app";
// AGPL-3.0 s.13: must point to the source of this modified version.
export const GITHUB_URL = "https://github.com/FrancescObrador/contractes-ib";
export const UPSTREAM_URL = "https://github.com/gerardgimenezadsuar/contractes-cat";
export const MAINTAINER_NAME = "FrancescObrador";
export const MAINTAINER_URL = "https://github.com/FrancescObrador";
export const DATA_LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";

/** BORME person pages and cross-entity lookups are disabled by default until legal review. */
export function isPersonPagesEnabled(): boolean {
  return process.env.ENABLE_BORME_PERSON_PAGES === "true";
}
