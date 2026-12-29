#!/usr/bin/env node
/**
 * CAIB Contracts Ingest Script
 *
 * Downloads the CAIB public contracts CSV and saves a cleaned JSON file
 * to data/caib/contracts.json for use by the Next.js app.
 *
 * Usage: node scripts/ingest.mjs
 *        pnpm ingest
 */

import { mkdirSync, writeFileSync, statSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import https from "https";
import { isAllowedHttpsUrl, maskNaturalPersonId, sanitizeHttpUrl } from "./sanitize.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const CAIB_CSV_URL =
  "https://intranet.caib.es/opendatacataleg/files/dataset/transparencia/TRA__contractes_publics_ca.csv";
const ALLOWED_HOSTS = ["intranet.caib.es", "caib.es", "*.caib.es"];
const MAX_REDIRECTS = 5;
const MAX_BYTES = 100 * 1024 * 1024; // 100 MB safety ceiling
const IDLE_TIMEOUT_MS = 120_000;
const TOTAL_TIMEOUT_MS = 180_000;

function redactUrl(raw) {
  try {
    const parsed = new URL(raw);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "<invalid-url>";
  }
}

const OUTPUT_DIR = join(ROOT, "data", "caib");
const OUTPUT_PATH = join(OUTPUT_DIR, "contracts.json");

const EXPECTED_COLUMNS = {
  0: "ÒRGAN CONTRACTACIÓ",
  1: "DATA DARRER ANUNCI PLATAFORMA",
  2: "EXPEDIENT",
  3: "ENLLAÇ",
  4: "TÍTOL",
  5: "TIPUS CONTRACTE",
  6: "PROCEDIMENT CONTRACTACIÓ",
  8: "PRESSUPOST EXPEDIENT SENSE IMPOSTS",
  12: "LOT",
  15: "RESULTAT ADJUDICACIÓ",
  16: "DATA ACORD ADJUDICACIÓ",
  17: "DATA FORMALITZACIÓ",
  18: "CIF ADJUDICATARI",
  19: "NOM ADJUDICATARI",
  20: "ADJUDICATARI ÉS PIME",
  21: "IMPORT ADJUDICACIÓ",
  22: "IMPORT ADJUDICACIÓ SENSE IVA",
  23: "OFERTES REBUDES",
  25: "FINANCIACIÓ UE",
};

/** Download an allowlisted HTTPS URL with redirect, timeout and size caps. */
function download(url, redirectCount = 0, deadlineMs = Date.now() + TOTAL_TIMEOUT_MS) {
  if (redirectCount > MAX_REDIRECTS) {
    const err = new Error("Too many redirects");
    err.noRetry = true;
    return Promise.reject(err);
  }
  if (!isAllowedHttpsUrl(url, ALLOWED_HOSTS)) {
    const err = new Error(`Blocked disallowed URL: ${redactUrl(url)}`);
    err.noRetry = true;
    return Promise.reject(err);
  }
  const remainingMs = deadlineMs - Date.now();
  if (remainingMs <= 0) {
    return Promise.reject(new Error("Total download timeout exceeded"));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let activeRes = null;
    const totalTimer = setTimeout(() => {
      if (activeRes) activeRes.destroy();
      req.destroy();
      done(reject, new Error("Total download timeout exceeded"));
    }, remainingMs);

    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(totalTimer);
      fn(value);
    };

    const req = https.get(url, { timeout: Math.min(IDLE_TIMEOUT_MS, remainingMs) }, (res) => {
      activeRes = res;
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        let nextUrl;
        try {
          nextUrl = new URL(res.headers.location, url).href;
        } catch {
          res.resume();
          const err = new Error("Invalid redirect location");
          err.noRetry = true;
          return done(reject, err);
        }
        res.resume();
        console.log(`Redirecting (${redirectCount + 1}/${MAX_REDIRECTS})...`);
        return download(nextUrl, redirectCount + 1, deadlineMs).then(
          (buf) => done(resolve, buf),
          (err) => done(reject, err)
        );
      }
      if (status !== 200) {
        res.resume();
        const err = new Error(`HTTP ${status}: ${redactUrl(url)}`);
        err.noRetry = status >= 400 && status < 500;
        return done(reject, err);
      }

      const contentLength = parseInt(res.headers["content-length"] || "", 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
        res.destroy();
        const err = new Error(`Response content-length exceeded max size of ${MAX_BYTES} bytes`);
        err.noRetry = true;
        return done(reject, err);
      }

      const chunks = [];
      let totalBytes = 0;
      res.on("data", (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_BYTES) {
          res.destroy();
          req.destroy();
          const err = new Error(`Response exceeded max size of ${MAX_BYTES} bytes`);
          err.noRetry = true;
          return done(reject, err);
        }
        chunks.push(chunk);
      });
      res.on("end", () => {
        if (settled) return;
        done(resolve, Buffer.concat(chunks));
      });
      res.on("error", (err) => done(reject, err));
    });
    req.on("error", (err) => done(reject, err));
    req.on("timeout", () => {
      req.destroy();
      done(reject, new Error("Request timeout"));
    });
  });
}

/** Download with retries (the CAIB server drops connections from time to time) */
async function downloadWithRetry(url, retries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await download(url);
    } catch (err) {
      if (attempt === retries || err?.noRetry) throw err;
      const wait = attempt * 5000;
      console.log(`Attempt ${attempt} failed: ${err.message}. Retrying in ${wait / 1000}s...`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/**
 * Parse a numeric string that may use comma as decimal separator.
 * Returns NaN if unparseable.
 */
function parseNum(raw) {
  if (!raw || raw.trim() === "") return NaN;
  return parseFloat(raw.trim().replace(",", "."));
}

/**
 * Extract a 4-digit year from a YYYY-MM-DD date string.
 * Returns null if the string is empty or unparseable.
 */
function extractYear(dateStr) {
  if (!dateStr || dateStr.trim() === "") return null;
  const m = dateStr.trim().match(/^(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Split a CSV line by semicolon, respecting quoted fields.
 */
function splitLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ";" && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/** Columns are read by position: stop if the publisher renames or moves any of them. */
function assertHeader(headerLine) {
  const norm = (s) =>
    (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toUpperCase();
  const header = splitLine(headerLine).map(norm);
  const bad = Object.entries(EXPECTED_COLUMNS).filter(([i, name]) => header[i] !== norm(name));
  if (bad.length > 0) {
    // Never print actual cell contents: if the header is missing this could log personal data.
    throw new Error(
      `Unexpected CSV header: ${bad.map(([i, name]) => `#${i} "${name}"`).join("; ")}`
    );
  }
}

/** Refuse an empty or truncated download. 33,917 contracts in Dec 2026; the source only grows. */
const MIN_ROWS = 30000;
function assertComplete(rows) {
  if (!(rows.length >= MIN_ROWS)) {
    throw new Error(`Only ${rows.length} rows, expected at least ${MIN_ROWS}`);
  }
}

async function main() {
  console.log("CAIB Contracts Ingest");
  console.log("====================");
  console.log(`Source: ${CAIB_CSV_URL}`);
  console.log("Downloading CSV...");

  const startTime = Date.now();
  const buffer = await downloadWithRetry(CAIB_CSV_URL);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(
    `Downloaded ${(buffer.length / 1024 / 1024).toFixed(1)} MB in ${elapsed}s`
  );

  const text = buffer.toString("utf-8");
  const lines = text.split(/\r?\n/);
  console.log(`Total lines (including header): ${lines.length}`);

  assertHeader(lines[0].replace(/^\uFEFF/, ""));

  // Skip header row (index 0)
  const dataLines = lines.slice(1);

  const contracts = [];
  let skippedUnadjudicated = 0;
  let skippedParseError = 0;
  let maskedNaturalPersonIds = 0;
  let strippedUnsafeUrls = 0;

  for (let i = 0; i < dataLines.length; i++) {
    const line = dataLines[i];
    if (!line.trim()) continue; // skip empty lines

    const cols = splitLine(line);

    const nom_organ = (cols[0] || "").trim();
    const data_publicacio_anunci = (cols[1] || "").trim();
    const codi_expedient = (cols[2] || "").trim();
    const raw_enllac = (cols[3] || "").trim();
    const enllac_publicacio = sanitizeHttpUrl(raw_enllac);
    if (raw_enllac && !enllac_publicacio) strippedUnsafeUrls++;
    const denominacio = (cols[4] || "").trim();
    const tipus_contracte = (cols[5] || "").trim();
    const procediment = (cols[6] || "").trim();
    const pressupost_licitacio_sense = parseNum(cols[8]);
    const numero_lot = (cols[12] || "").trim();
    const resultat = (cols[15] || "").trim();
    const data_adjudicacio_contracte = (cols[16] || "").trim();
    const data_formalitzacio_contracte = (cols[17] || "").trim();
    const raw_id = (cols[18] || "").trim();
    const identificacio_adjudicatari = maskNaturalPersonId(raw_id);
    if (raw_id && identificacio_adjudicatari !== raw_id) maskedNaturalPersonIds++;
    const denominacio_adjudicatari = (cols[19] || "").trim();
    const es_pime_raw = (cols[20] || "").trim();
    const import_adjudicacio_amb_iva = parseNum(cols[21]);
    const import_adjudicacio_sense = parseNum(cols[22]);
    const ofertes_rebudes_raw = parseInt((cols[23] || "").trim(), 10);
    const financiacio_ue_raw = (cols[25] || "").trim();

    // Filter: skip unadjudicated rows
    if (!identificacio_adjudicatari || !denominacio_adjudicatari) {
      skippedUnadjudicated++;
      continue;
    }
    if (!(import_adjudicacio_sense > 0)) {
      skippedUnadjudicated++;
      continue;
    }

    // Determine year from best available date
    const year =
      extractYear(data_adjudicacio_contracte) ||
      extractYear(data_formalitzacio_contracte) ||
      extractYear(data_publicacio_anunci);

    if (!year) {
      skippedParseError++;
      continue;
    }

    const es_pime = es_pime_raw === "Sí" ? "Sí" : "No";
    const financiacio_ue = financiacio_ue_raw === "Sí" ? "Sí" : "No";
    const ofertes_rebudes = Number.isFinite(ofertes_rebudes_raw)
      ? ofertes_rebudes_raw
      : 0;

    contracts.push({
      nom_organ,
      data_publicacio_anunci,
      year,
      codi_expedient,
      enllac_publicacio,
      denominacio,
      tipus_contracte,
      procediment,
      pressupost_licitacio_sense: isNaN(pressupost_licitacio_sense)
        ? 0
        : pressupost_licitacio_sense,
      numero_lot,
      resultat,
      data_adjudicacio_contracte,
      data_formalitzacio_contracte,
      identificacio_adjudicatari,
      denominacio_adjudicatari,
      es_pime,
      import_adjudicacio_amb_iva: isNaN(import_adjudicacio_amb_iva)
        ? 0
        : import_adjudicacio_amb_iva,
      import_adjudicacio_sense: isNaN(import_adjudicacio_sense)
        ? 0
        : import_adjudicacio_sense,
      ofertes_rebudes,
      financiacio_ue,
    });
  }

  console.log(`\nParsing results:`);
  console.log(`  Contracts kept:          ${contracts.length.toLocaleString()}`);
  console.log(`  Skipped (unadjudicated): ${skippedUnadjudicated.toLocaleString()}`);
  console.log(`  Skipped (parse error):   ${skippedParseError.toLocaleString()}`);
  console.log(`  Masked natural-person IDs: ${maskedNaturalPersonIds}`);
  console.log(`  Stripped unsafe URLs:    ${strippedUnsafeUrls}`);

  assertComplete(contracts);

  // Ensure output directory exists
  mkdirSync(OUTPUT_DIR, { recursive: true });

  // Write JSON
  console.log(`\nWriting to: ${OUTPUT_PATH}`);
  writeFileSync(OUTPUT_PATH, JSON.stringify(contracts), "utf-8");

  const stat = statSync(OUTPUT_PATH);
  console.log(
    `File size: ${(stat.size / 1024 / 1024).toFixed(2)} MB`
  );
  console.log("Done.");
}

main().catch((err) => {
  console.error("Ingest failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
