// Run: pnpm test  (zero npm dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { spawnSync, spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SRC = new URL("../src/", import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/")) {
      const target = `${SRC}${spec.slice(2)}`;
      return next(target.endsWith(".mjs") ? target : `${target}.ts`, ctx);
    }
    if (spec.startsWith("./") && ctx.parentURL?.startsWith(SRC)) {
      return next(spec.endsWith(".mjs") ? spec : `${spec}.ts`, ctx);
    }
    return next(spec, ctx);
  },
});

const utils = await import(`${SRC}lib/utils.ts`);
const reqUtils = await import(`${SRC}lib/request-utils.ts`);
const search = await import(`${SRC}lib/search.ts`);
const jsonld = await import(`${SRC}lib/seo/jsonld.ts`);
const constants = await import(`${SRC}config/constants.ts`);
const companyIdentity = await import(`${SRC}lib/company-identity.ts`);
const sanitize = await import("../scripts/sanitize.mjs");

function walkSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function runCliAsync(cliPath, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString("utf-8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf-8"); });
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

test("sanitizeHttpUrl / getPublicationUrl / getSafeBormePdfUrl reject unsafe URLs", () => {
  const bad = [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///C:/Users/e12345678z/Downloads/doc.pdf",
    "vbscript:msgbox(1)",
    "https://user:pass@www.caib.es/doc",
    "https://www.caib.es/\nfoo",
    "/relative/path",
    "",
    null,
    undefined,
  ];
  for (const url of bad) {
    assert.equal(utils.sanitizeHttpUrl(url), null, `expected null for ${String(url)}`);
    assert.equal(utils.getPublicationUrl(url ?? undefined), null);
    assert.equal(utils.getSafeBormePdfUrl(url), null);
  }
  assert.equal(
    utils.getPublicationUrl("https://www.caib.es/eboibfront/"),
    "https://www.caib.es/eboibfront/"
  );
  assert.equal(utils.getSafeBormePdfUrl("http://www.boe.es/borme/test.pdf"), null);
  assert.equal(utils.getSafeBormePdfUrl("https://evil.example/borme/test.pdf"), null);
  assert.equal(utils.getSafeBormePdfUrl("https://evilboe.es/borme/test.pdf"), null);
  assert.equal(utils.getSafeBormePdfUrl("https://www.boe.es:8443/borme/test.pdf"), null);
  assert.equal(
    utils.getSafeBormePdfUrl("https://www.boe.es/borme/test.pdf"),
    "https://www.boe.es/borme/test.pdf"
  );
  assert.equal(
    utils.getSafeBormePdfUrl("https://boe.es/borme/test.pdf"),
    "https://boe.es/borme/test.pdf"
  );
});

test("safeJsonLd escapes HTML/script breakout characters and round-trips", () => {
  const payload = { name: "</script><script>alert(1)</script>&>" };
  const serialized = jsonld.safeJsonLd(payload);
  assert.equal(serialized.includes("<"), false);
  assert.equal(serialized.includes(">"), false);
  assert.equal(serialized.includes("&"), false);
  assert.equal(serialized.includes("\\u003c"), true);
  assert.equal(serialized.includes("\\u003e"), true);
  assert.equal(serialized.includes("\\u0026"), true);
  assert.deepEqual(JSON.parse(serialized), payload);
});

test("isPersonPagesEnabled is strictly opt-in for exact 'true'", () => {
  const prev = process.env.ENABLE_BORME_PERSON_PAGES;
  try {
    delete process.env.ENABLE_BORME_PERSON_PAGES;
    assert.equal(constants.isPersonPagesEnabled(), false);
    for (const val of ["", "false", "1", "TRUE", "True", " true "]) {
      process.env.ENABLE_BORME_PERSON_PAGES = val;
      assert.equal(constants.isPersonPagesEnabled(), false, `expected false for "${val}"`);
    }
    process.env.ENABLE_BORME_PERSON_PAGES = "true";
    assert.equal(constants.isPersonPagesEnabled(), true);
  } finally {
    if (prev === undefined) delete process.env.ENABLE_BORME_PERSON_PAGES;
    else process.env.ENABLE_BORME_PERSON_PAGES = prev;
  }
});

test("isLegalEntityId separates legal entities from potential natural persons", () => {
  for (const id of ["***1234**", "****1234*", "12345678Z", "Y6888747P", "ESY6888747P", "NOM:Joan Soler", "", "B123"]) {
    assert.equal(companyIdentity.isLegalEntityId(id), false, `expected false for ${id}`);
  }
  for (const id of ["B12345674", "G12345674", "P0700000C", "S0711001H"]) {
    assert.equal(companyIdentity.isLegalEntityId(id), true, `expected true for ${id}`);
  }
});

test("csvEscape neutralizes formula injection and quotes CR/LF/commas", () => {
  assert.equal(reqUtils.csvEscape("=1+1"), "'=1+1");
  assert.equal(reqUtils.csvEscape("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(reqUtils.csvEscape("-1+1"), "'-1+1");
  assert.equal(reqUtils.csvEscape("@cmd"), "'@cmd");
  assert.equal(reqUtils.csvEscape("|cmd"), "'|cmd");
  assert.equal(reqUtils.csvEscape(" |cmd"), "' |cmd");
  assert.equal(reqUtils.csvEscape("  =HYPERLINK(\"x\")"), "\"'  =HYPERLINK(\"\"x\"\")\"");
  assert.equal(reqUtils.csvEscape("\tHYPERLINK(\"x\")"), "\"'\tHYPERLINK(\"\"x\"\")\"");
  assert.equal(reqUtils.csvEscape("\t123"), "'\t123");
  assert.equal(reqUtils.csvEscape("\r-123"), "\"'\r-123\"");
  assert.equal(reqUtils.csvEscape("\u0000-123"), "'\u0000-123");
  assert.equal(reqUtils.csvEscape("\u007f=1+1"), "'\u007f=1+1");
  assert.equal(reqUtils.csvEscape("\u200b=1+1"), "'\u200b=1+1");
  assert.equal(reqUtils.csvEscape("\ufeff=1+1"), "'\ufeff=1+1");
  assert.equal(reqUtils.csvEscape("\rcmd"), "\"'\rcmd\"");
  assert.equal(reqUtils.csvEscape("\n=1+1"), "\"'\n=1+1\"");
  assert.equal(reqUtils.csvEscape("a\rb"), "\"a\rb\"");
  // Non-finite numbers produce empty cell; plain signed numbers remain unprefixed.
  assert.equal(reqUtils.csvEscape(NaN), "");
  assert.equal(reqUtils.csvEscape(Infinity), "");
  assert.equal(reqUtils.csvEscape(-Infinity), "");
  assert.equal(reqUtils.csvEscape("-123.45"), "-123.45");
  assert.equal(reqUtils.csvEscape(42), "42");
});

test("request parameter helpers reject malformed, prototype and out-of-range inputs", () => {
  assert.equal(reqUtils.safeDecodeURIComponent("%E0%A4%A"), null);
  assert.equal(reqUtils.safeDecodeURIComponent("%ZZ"), null);
  assert.equal(reqUtils.safeDecodeURIComponent("foo%00bar"), null);
  assert.equal(reqUtils.safeDecodeURIComponent("foo%0Abar"), null);
  assert.equal(reqUtils.safeDecodeURIComponent("Palma%20de%20Mallorca"), "Palma de Mallorca");

  assert.equal(reqUtils.firstParam(["first", "second"]), "first");
  assert.equal(reqUtils.firstParam(undefined), "");

  assert.equal(reqUtils.parseSafePage("-1"), 1);
  assert.equal(reqUtils.parseSafePage("0"), 1);
  assert.equal(reqUtils.parseSafePage("abc"), 1);
  assert.equal(reqUtils.parseSafePage(["3", "9"]), 3);
  assert.equal(reqUtils.parseSafePage("999999", 500), 500);

  assert.equal(reqUtils.parseSafeLimit("-5", 50, 100), 50);
  assert.equal(reqUtils.parseSafeLimit("999", 50, 100), 100);
  assert.equal(reqUtils.parseSafeLimit("25", 50, 100), 25);

  const map = { "date-desc": "ok" };
  assert.equal(reqUtils.pickFromRecord(map, "date-desc"), "ok");
  assert.equal(reqUtils.pickFromRecord(map, "toString"), undefined);
  assert.equal(reqUtils.pickFromRecord(map, "constructor"), undefined);
  assert.equal(reqUtils.pickFromRecord(map, "__proto__"), undefined);
});

test("searchTokens and searchMatcher bound huge queries", () => {
  const huge = Array.from({ length: 500 }, (_, i) => `word${i}`).join(" ") + " " + "x".repeat(10000);
  const tokens = search.searchTokens(huge);
  assert.ok(tokens.length <= 6);
  const matcher = search.searchMatcher(huge);
  assert.equal(matcher(tokens.join(" ")), true);
});

test("maskNaturalPersonId masks DNI, NIE, formatted IDs, 7-digit DNIs and K/L/M NIFs", () => {
  assert.equal(sanitize.maskNaturalPersonId("ESY6888747P"), "***8874**");
  assert.equal(sanitize.maskNaturalPersonId("12345678Z"), "***4567**");
  assert.equal(sanitize.maskNaturalPersonId("12.345.678-Z"), "***4567**");
  assert.equal(sanitize.maskNaturalPersonId("12.345.678\u2013Z"), "***4567**");
  assert.equal(sanitize.maskNaturalPersonId("X-1234567-L"), "***3456**");
  assert.equal(sanitize.maskNaturalPersonId("ES-12345678 Z"), "***4567**");
  assert.equal(sanitize.maskNaturalPersonId("1234567Z"), "***3456**");
  assert.equal(sanitize.maskNaturalPersonId("K1234567A"), "***3456**");
  assert.equal(sanitize.maskNaturalPersonId("L1234567B"), "***3456**");
  assert.equal(sanitize.maskNaturalPersonId("M1234567C"), "***3456**");
  // Legal entity NIFs are preserved.
  assert.equal(sanitize.maskNaturalPersonId("B12345674"), "B12345674");
  assert.equal(sanitize.maskNaturalPersonId("P0700000C"), "P0700000C");
});

test("isAllowedHttpsUrl enforces HTTPS, default port 443, no creds and host allowlist", () => {
  const hosts = ["intranet.caib.es", "*.caib.es"];
  assert.equal(sanitize.isAllowedHttpsUrl("https://intranet.caib.es/file.csv", hosts), true);
  assert.equal(sanitize.isAllowedHttpsUrl("https://www.caib.es/file.csv", hosts), true);
  assert.equal(sanitize.isAllowedHttpsUrl("http://intranet.caib.es/file.csv", hosts), false);
  assert.equal(sanitize.isAllowedHttpsUrl("https://intranet.caib.es:8443/file.csv", hosts), false);
  assert.equal(sanitize.isAllowedHttpsUrl("https://user:pass@intranet.caib.es/file.csv", hosts), false);
  assert.equal(sanitize.isAllowedHttpsUrl("https://evilcaib.es/file.csv", hosts), false);
});

test("CLI rejects SSRF base URLs and prototype-polluting flags", () => {
  const cliPath = fileURLToPath(
    new URL("../packages/contractes-cli/bin/contractes.js", import.meta.url)
  );
  const badBaseUrls = [
    "http://example.com",
    "https://169.254.169.254",
    "https://metadata.google.internal",
    "https://foo.localhost",
    "https://[::ffff:169.254.169.254]",
    "https://[::ffff:0:a9fe:a9fe]",
    "https://[64:ff9b:1::a9fe:a9fe]",
    "https://[ff02::1]",
    "https://user:pass@contractes-ib.vercel.app",
  ];
  for (const baseUrl of badBaseUrls) {
    const res = spawnSync(
      process.execPath,
      [cliPath, "search-contracts", "--base-url", baseUrl],
      { encoding: "utf-8", timeout: 5000 }
    );
    assert.notEqual(res.status, 0, `expected non-zero exit for ${baseUrl}`);
  }
  const protoRes = spawnSync(
    process.execPath,
    [cliPath, "attribution", "--__proto__=polluted"],
    { encoding: "utf-8", timeout: 5000 }
  );
  assert.notEqual(protoRes.status, 0, "expected non-zero exit for --__proto__");
});

test("CLI handles valid JSON, blocks redirects, and caps streaming/error bodies", async () => {
  const cliPath = fileURLToPath(
    new URL("../packages/contractes-cli/bin/contractes.js", import.meta.url)
  );
  const server = http.createServer((req, res) => {
    const url = req.url || "";
    if (url.startsWith("/api/contractes?search=ok")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: 1 }], total: 1 }));
      return;
    }
    if (url.startsWith("/api/contractes?search=redirect")) {
      res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" });
      res.end();
      return;
    }
    if (url.startsWith("/api/contractes?search=huge")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      const chunk = "a".repeat(1024 * 1024);
      for (let i = 0; i < 12; i += 1) res.write(chunk);
      res.end();
      return;
    }
    if (url.startsWith("/api/contractes?search=bigerr")) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("E".repeat(25_000));
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const okRes = await runCliAsync(cliPath, ["search-contracts", "--base-url", baseUrl, "--search", "ok"]);
    assert.equal(okRes.status, 0);
    assert.deepEqual(JSON.parse(okRes.stdout), { data: [{ id: 1 }], total: 1 });

    const redirRes = await runCliAsync(cliPath, ["search-contracts", "--base-url", baseUrl, "--search", "redirect"]);
    assert.notEqual(redirRes.status, 0);

    const hugeRes = await runCliAsync(cliPath, ["search-contracts", "--base-url", baseUrl, "--search", "huge"]);
    assert.notEqual(hugeRes.status, 0);

    const errRes = await runCliAsync(cliPath, ["search-contracts", "--base-url", baseUrl, "--search", "bigerr"]);
    assert.notEqual(errRes.status, 0);
    assert.ok(errRes.stderr.length < 1000, `expected bounded stderr, got ${errRes.stderr.length}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("BORME SQLite FTS5 quoted tokens and escaped LIKE fallback behave safely", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE person_summary (
        person_name TEXT PRIMARY KEY,
        person_name_norm TEXT,
        num_companies INTEGER,
        num_companies_with_nif INTEGER,
        active_spans INTEGER,
        total_spans INTEGER
      );
      CREATE VIRTUAL TABLE person_summary_fts USING fts5(person_name_norm, content='person_summary', content_rowid='rowid');
      INSERT INTO person_summary VALUES
        ('ANDREU NOTA, PERE', 'ANDREU NOTA PERE', 2, 2, 1, 2),
        ('GARCIA%LOPEZ_TEST', 'GARCIA%LOPEZ_TEST', 1, 1, 1, 1),
        ('NORMAL, JOAN', 'NORMAL JOAN', 1, 1, 1, 1);
      INSERT INTO person_summary_fts(rowid, person_name_norm) SELECT rowid, person_name_norm FROM person_summary;
    `);

    // Quoted FTS5 operator words must not trigger syntax errors.
    for (const term of ["AND", "NOT", "OR", "NEAR"]) {
      const stmt = db.prepare(`
        SELECT p.person_name
        FROM person_summary p
        JOIN person_summary_fts f ON f.rowid = p.rowid
        WHERE person_summary_fts MATCH ?
      `);
      assert.doesNotThrow(() => stmt.all(`"${term}"*`));
    }

    // Escaped LIKE query matches literal % and _ without treating them as wildcards.
    const escapedLike = db.prepare(`
      SELECT person_name,
             CASE WHEN upper(p_name) LIKE upper(?) ESCAPE '\\' THEN 1 ELSE 0 END AS ordered_match
      FROM (SELECT *, person_name AS p_name FROM person_summary)
      WHERE upper(person_name) LIKE upper(?) ESCAPE '\\'
    `);
    const rows = escapedLike.all("%\\%LOPEZ\\_%", "%\\%LOPEZ\\_%");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].person_name, "GARCIA%LOPEZ_TEST");
    assert.equal(escapedLike.all("%\\%%", "%\\%%").length, 1);
  } finally {
    db.close();
  }
});

test("static security invariants hold across config, source and repo hygiene", () => {
  const nextConfig = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf-8");
  assert.match(nextConfig, /poweredByHeader:\s*false/);
  assert.match(nextConfig, /Strict-Transport-Security/);
  assert.match(nextConfig, /Content-Security-Policy/);
  assert.match(nextConfig, /default-src 'self'/);
  assert.match(nextConfig, /script-src 'self'/);
  assert.match(nextConfig, /object-src 'none'/);
  assert.match(nextConfig, /frame-ancestors 'self'/);
  assert.match(nextConfig, /upgrade-insecure-requests/);
  assert.match(nextConfig, /X-Content-Type-Options/);
  assert.match(nextConfig, /X-Frame-Options/);
  assert.equal(nextConfig.includes("./data/caib/*.json"), false);

  const srcFiles = walkSourceFiles(path.join(ROOT, "src"));
  for (const file of srcFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    const content = fs.readFileSync(file, "utf-8");
    if (rel !== "src/lib/request-utils.ts") {
      assert.equal(/\bdecodeURIComponent\(/.test(content), false, `unguarded decodeURIComponent in ${rel}`);
      assert.equal(/function\s+csvEscape\s*\(/.test(content), false, `duplicate csvEscape in ${rel}`);
    }
    if (/href=\{\s*span\.source_pdf\s*\}/.test(content)) {
      assert.fail(`raw source_pdf href in ${rel}`);
    }
    if (/href=\{\s*person\.sourcePdf\s*\}/.test(content)) {
      assert.match(content, /getSafeBormePdfUrl\(/, `unsanitized person.sourcePdf href in ${rel}`);
    }
    assert.equal(/SORT_MAP\[(?!["'])/.test(content), false, `dynamic SORT_MAP indexing in ${rel}`);
    if (content.includes("dangerouslySetInnerHTML")) {
      assert.match(content, /safeJsonLd\(/, `dangerouslySetInnerHTML without safeJsonLd in ${rel}`);
    }
  }

  assert.equal(fs.existsSync(path.join(ROOT, "package-lock.json")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "src/lib/csv.ts")), false);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf-8"));
  assert.equal(pkg.dependencies?.["better-sqlite3"], undefined);
  assert.equal(pkg.devDependencies?.["better-sqlite3"], undefined);
});
