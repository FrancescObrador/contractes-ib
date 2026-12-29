#!/usr/bin/env node

const DEFAULT_BASE_URL = "https://contractes-ib.vercel.app";
const BASE_URL = process.env.CONTRACTES_API_BASE || DEFAULT_BASE_URL;
const VERSION = "0.1.0";
const REQUEST_TIMEOUT_MS = 15_000;
const FORBIDDEN_FLAGS = new Set(["__proto__", "constructor", "prototype"]);

const SOURCE_ATTRIBUTION = {
  dataset_id: "c992354b-7546-4280-a144-6211f6ecfed4",
  dataset_name:
    "Contractes de la Comunitat Autonoma de les Illes Balears (CAIB)",
  publisher: "Govern de les Illes Balears",
  source_url:
    "https://intranet.caib.es/opendatacataleg/dataset/c992354b-7546-4280-a144-6211f6ecfed4",
  license: "Creative Commons Attribution (CC BY)",
  license_url: "https://creativecommons.org/licenses/by/4.0/"
};

const HELP = `contractes ${VERSION}

CLI for contractes.ib public contract data.

Usage:
  contractes <command> [options]

Commands:
  search-contracts       Search contracts
  search-companies       Search awardee companies
  search-organs          Search contracting organs
  organ-top-companies    Top companies for one organ
  person-contracts       Contracts linked to a person (when enabled)
  attribution            Print source attribution metadata
  help                   Show help
  version                Show version

Global options:
  --base-url <url>       API base URL (default: ${BASE_URL})
  --raw                  Print raw response (no pretty formatting)

Examples:
  contractes search-contracts --search "neteja" --year 2025 --page 1
  contractes search-contracts --nif B12345674 --sort amount-desc
  contractes search-companies --search "ferrovial" --page 1
  contractes search-organs --search "ajuntament" --limit 25
  contractes organ-top-companies --organ "Consell de Mallorca" --limit 10
`;

function parseArgs(argv) {
  const out = { _: [], flags: Object.create(null) };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token) continue;

    if (!token.startsWith("--")) {
      out._.push(token);
      continue;
    }

    const eqIndex = token.indexOf("=");
    if (eqIndex > -1) {
      const key = token.slice(2, eqIndex);
      if (FORBIDDEN_FLAGS.has(key)) {
        exitWithError(`Disallowed flag: --${key}`);
      }
      out.flags[key] = token.slice(eqIndex + 1);
      continue;
    }

    const key = token.slice(2);
    if (FORBIDDEN_FLAGS.has(key)) {
      exitWithError(`Disallowed flag: --${key}`);
    }
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out.flags[key] = next;
      i += 1;
    } else {
      out.flags[key] = true;
    }
  }

  return out;
}

function isDisallowedIpv4(a, b) {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking 198.18.0.0/15
  if (a >= 224) return true; // Multicast & reserved 224.0.0.0/4+
  return false;
}

function isPrivateOrLinkLocalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "0.0.0.0" || h === "::" || h === "::1") return true;
  if (
    h === "localhost." ||
    h.endsWith(".localhost") ||
    h.endsWith(".localhost.") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }

  // Standard IPv4 dotted quad
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    return isDisallowedIpv4(Number(ipv4[1]), Number(ipv4[2]));
  }

  // IPv4-mapped (::ffff:aabb:ccdd), IPv4-compatible (::aabb:ccdd), SIIT (::ffff:0:aabb:ccdd),
  // and NAT64 (64:ff9b:: / 64:ff9b:1::)
  const v6MappedHex = h.match(/^(?:::(?:ffff:(?:0:)?)?|64:ff9b:(?:1:)?:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v6MappedHex) {
    const hi = parseInt(v6MappedHex[1], 16);
    const a = (hi >> 8) & 0xff;
    const b = hi & 0xff;
    return isDisallowedIpv4(a, b);
  }
  const v6MappedDotted = h.match(/^(?:::(?:ffff:(?:0:)?)?|64:ff9b:(?:1:)?:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v6MappedDotted) {
    return isDisallowedIpv4(Number(v6MappedDotted[1]), Number(v6MappedDotted[2]));
  }

  // IPv6 link-local fe80::/10, deprecated site-local fec0::/10, ULA fc00::/7, multicast ff00::/8
  if (/^fe[89abcdef][0-9a-f]:/.test(h)) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(h)) return true;
  if (/^ff[0-9a-f]{2}:/.test(h)) return true;
  return false;
}

function validateBaseUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    exitWithError(`Invalid --base-url: ${raw}`);
  }
  if (parsed.username !== "" || parsed.password !== "") {
    exitWithError("Credentials in --base-url are not allowed");
  }
  const host = parsed.hostname.toLowerCase();
  const isLocalLoopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (parsed.protocol === "http:" && !isLocalLoopback) {
    exitWithError("Only https:// base URLs are allowed (http:// only for localhost/127.0.0.1)");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    exitWithError(`Disallowed URL scheme: ${parsed.protocol}`);
  }
  if (!isLocalLoopback && isPrivateOrLinkLocalHost(host)) {
    exitWithError(`Disallowed private or link-local host: ${host}`);
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function readBaseUrl(flags) {
  const raw = (typeof flags["base-url"] === "string" && flags["base-url"]) || BASE_URL;
  return validateBaseUrl(raw);
}

function readRawMode(flags) {
  return flags.raw === true;
}

function pickFlags(flags, map) {
  const params = new URLSearchParams();
  for (const [flagName, queryName] of map) {
    const value = flags[flagName];
    if (typeof value === "string" && value.trim()) {
      params.set(queryName, value.trim());
    }
  }
  return params;
}

function printJson(data) {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

function exitWithError(message, details) {
  process.stderr.write(`Error: ${message}\n`);
  if (details) {
    process.stderr.write(`${String(details).slice(0, 300)}\n`);
  }
  process.exit(1);
}

async function readResponseTextCapped(response, maxBytes, truncateOnLimit = false) {
  if (!response.body || typeof response.body.getReader !== "function") {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf-8") > maxBytes) {
      if (truncateOnLimit) return text.slice(0, maxBytes);
      exitWithError(`Response exceeded max size of ${maxBytes} bytes`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      if (truncateOnLimit) {
        const keep = Math.max(0, value.byteLength - (totalBytes - maxBytes));
        if (keep > 0) chunks.push(Buffer.from(value.subarray(0, keep)));
        await reader.cancel().catch(() => {});
        return Buffer.concat(chunks).toString("utf-8");
      }
      await reader.cancel().catch(() => {});
      exitWithError(`Response exceeded max size of ${maxBytes} bytes`);
    }
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks).toString("utf-8");
}

async function requestJson(url, raw) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await readResponseTextCapped(response, 4096, true);
    exitWithError(`Request failed (${response.status})`, text.slice(0, 300));
  }

  const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
  const contentLength = parseInt(response.headers.get("content-length") || "", 10);
  if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
    if (response.body) await response.body.cancel().catch(() => {});
    exitWithError(`Response exceeded max size of ${MAX_RESPONSE_BYTES} bytes`);
  }
  const text = await readResponseTextCapped(response, MAX_RESPONSE_BYTES, false);
  const data = JSON.parse(text);
  if (raw) {
    process.stdout.write(`${JSON.stringify(data)}\n`);
    return;
  }
  printJson(data);
}

async function run() {
  const parsed = parseArgs(process.argv.slice(2));
  const command = parsed._[0];
  const flags = parsed.flags;
  const raw = readRawMode(flags);

  if (!command || command === "help" || flags.help === true) {
    process.stdout.write(HELP);
    return;
  }

  if (command === "version") {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  if (command === "attribution") {
    printJson(SOURCE_ATTRIBUTION);
    return;
  }

  const baseUrl = readBaseUrl(flags);

  if (command === "search-contracts") {
    const params = pickFlags(flags, [
      ["search", "search"],
      ["year", "year"],
      ["tipus-contracte", "tipus_contracte"],
      ["procediment", "procediment"],
      ["amount-min", "amountMin"],
      ["amount-max", "amountMax"],
      ["nom-organ", "nom_organ"],
      ["nif", "nif"],
      ["awardee-name", "awardee_name"],
      ["sort", "sort"],
      ["page", "page"]
    ]);
    await requestJson(`${baseUrl}/api/contractes?${params.toString()}`, raw);
    return;
  }

  if (command === "search-companies") {
    const params = pickFlags(flags, [
      ["search", "search"],
      ["cpv", "cpv"],
      ["page", "page"],
      ["include-total", "includeTotal"]
    ]);
    await requestJson(`${baseUrl}/api/empreses?${params.toString()}`, raw);
    return;
  }

  if (command === "search-organs") {
    const params = pickFlags(flags, [
      ["search", "search"],
      ["page", "page"],
      ["limit", "limit"],
      ["include-total", "includeTotal"],
      ["include-current-year", "includeCurrentYear"]
    ]);
    await requestJson(`${baseUrl}/api/organismes?${params.toString()}`, raw);
    return;
  }

  if (command === "organ-top-companies") {
    const params = pickFlags(flags, [
      ["organ", "organ"],
      ["limit", "limit"]
    ]);
    if (!params.get("organ")) {
      exitWithError("Missing --organ for organ-top-companies");
    }
    await requestJson(`${baseUrl}/api/organismes/top-empreses?${params.toString()}`, raw);
    return;
  }

  if (command === "person-contracts") {
    const name = flags.name;
    if (typeof name !== "string" || !name.trim()) {
      exitWithError("Missing --name for person-contracts");
    }
    const encodedName = encodeURIComponent(name.trim());
    const params = pickFlags(flags, [
      ["sort", "sort"],
      ["page", "page"],
      ["nom-organ", "nom_organ"],
      ["date-from", "date_from"],
      ["date-to", "date_to"],
      ["nif-windows", "nif_windows"],
      ["nifs", "nifs"]
    ]);
    await requestJson(
      `${baseUrl}/api/persones/${encodedName}/contractes?${params.toString()}`,
      raw
    );
    return;
  }

  exitWithError(
    `Unknown command: ${command}`,
    "Run `contractes help` to list available commands."
  );
}

run().catch((error) => {
  exitWithError("Unhandled error", error instanceof Error ? error.message : String(error));
});
