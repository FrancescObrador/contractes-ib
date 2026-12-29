// Run: pnpm test  (synthetic data only, no framework)
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SRC = new URL("../src/", import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/")) return next(`${SRC}${spec.slice(2)}.ts`, ctx);
    if (spec.startsWith("./") && ctx.parentURL?.startsWith(SRC)) return next(`${spec}.ts`, ctx);
    return next(spec, ctx);
  },
});

const row = (id, name, amount, organ = "Conselleria A") => ({
  nom_organ: organ, year: 2025, codi_expedient: "X", denominacio: "T", procediment: "Negociat sense Publicitat",
  identificacio_adjudicatari: id, denominacio_adjudicatari: name,
  import_adjudicacio_sense: amount, import_adjudicacio_amb_iva: amount,
  data_adjudicacio_contracte: "2025-01-01",
});
const dir = mkdtempSync(join(tmpdir(), "contractes-"));
mkdirSync(join(dir, "data/caib"), { recursive: true });
writeFileSync(join(dir, "data/caib/contracts.json"), JSON.stringify([
  row("***1234**", "Persona U", 10),
  row("***1234**", "PERSONA  U", 5),
  row("***1234**", "Persona Dos", 100, "Conselleria C"),
  row("***9999**", "Persona Sola", 7),
  row("B00000001", "Empresa SL", 1),
  row("B00000001", "Empresa, S.L.", 2, "Conselleria A i B"),
]));
process.chdir(dir);
const api = await import(`${SRC}lib/api.ts`);

test("people sharing a masked id are not merged", async () => {
  assert.equal(await api.fetchUniqueCompanies(), 4);
  const { company } = await api.fetchCompanyDetail("***1234**", "Persona U");
  assert.deepEqual([company.denominacio_adjudicatari, company.total], ["Persona U", "15"]);
  assert.equal(await api.fetchCompanyContractsCount("***1234**", "Persona Dos"), 1);
  assert.equal(await api.fetchContractsCount({ nif: "***1234**", awardee_name: "Persona U" }), 2);
  const list = await api.fetchCompanies(0, 10);
  assert.equal(list.find((c) => c.denominacio_adjudicatari === "Persona U").total_current_year !== undefined, true);
});

test("ambiguous or unknown masked ids never show somebody else", async () => {
  assert.equal(await api.fetchCompanyContractsCount("***1234**"), 0);
  assert.equal(await api.fetchContractsCount({ nif: "***1234**", nom_organ: "Conselleria C" }), 0);
  assert.equal(await api.fetchCompanyContractsCount("***0000**", "Persona"), 0);
  assert.equal(await api.fetchCompanyContractsCount("***9999**"), 1);
  assert.deepEqual(await api.fetchCompanyIdsPage(0, 10), ["B00000001"]);
});

test("a full NIF keeps every spelling of the name, and organ filter accepts partial text", async () => {
  assert.equal(await api.fetchContractsCount({ nif: "B00000001", awardee_name: "Empresa SL" }), 2);
  assert.equal(await api.fetchContractsCount({ nom_organ: "Conselleria A" }), 4);
  assert.equal(await api.fetchContractsCount({ nom_organ: "a i b" }), 1);
});

test("search ignores accents, case and word order", async () => {
  const { searchMatcher } = await import(`${SRC}lib/search.ts`);
  assert.equal(searchMatcher("balears educacio")("Conselleria d'Educació", "Illes Balears"), true);
  assert.equal(searchMatcher("COLLEGI")("Col·legi públic"), true);
  assert.equal(searchMatcher("educació sanitat")("Conselleria d'Educació"), false);
  assert.equal(await api.fetchContractsCount({ search: "sola persóna" }), 1);
  assert.equal(await api.fetchCompaniesCount("sl empresa"), 1);
  assert.equal(await api.fetchContractsCount({ procediment: "Negociat sense publicitat" }), 6);
});

test("competition only counts open procedures with recorded offers", () => {
  const c = (procediment, ofertes_rebudes) => ({ procediment, ofertes_rebudes });
  const rows = [c("Obert", 1), c("Obert simplificat", 3), c("Obert", 0), c("Contracte menor", 1), c("Negociat sense publicitat", 1)];
  assert.deepEqual(api.summarizeCompetition(rows), { contracts: 2, singleOffer: 1, avgOffers: 2 });
});

test("non-existent organs and companies report zero counts (for 404 guards)", async () => {
  const organDetail = await api.fetchOrganDetail("__NONEXISTENT_ORGAN__");
  assert.equal(organDetail.organ.num_contracts, "0");
  const companyDetail = await api.fetchCompanyDetail("__NONEXISTENT_COMPANY__");
  assert.equal(companyDetail.company.num_contracts, "0");
});
