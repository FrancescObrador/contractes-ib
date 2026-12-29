/**
 * Shared sanitization helpers for CAIB contract ingestion.
 * Kept dependency-free so scripts/ingest.mjs and Node tests can import directly.
 */

// Matches Spanish DNI (7-8 digits + letter), NIE (X/Y/Z + 7 digits + letter),
// and natural-person NIF (K/L/M + 7 digits + letter), with optional ES prefix.
const UNMASKED_NATURAL_PERSON_ID = /^(?:ES)?(\d{7,8}[A-Z]|[XYZKLM]\d{7}[A-Z])$/;

/**
 * Mask unmasked natural-person Spanish DNI/NIE/K/L/M identifiers following
 * LOPDGDD DA 7a (keep 4 middle digits visible, hide prefix and check letter).
 */
export function maskNaturalPersonId(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const compact = trimmed.toUpperCase().replace(/[\s.\-\u2010-\u2015\u2212]/g, "");
  const match = UNMASKED_NATURAL_PERSON_ID.exec(compact);
  if (!match) return trimmed;
  let id = match[1];
  // Left-pad 7-digit Excel-truncated DNIs to 8 digits before slicing.
  if (/^\d{7}[A-Z]$/.test(id)) {
    id = `0${id}`;
  }
  const visible = id.slice(3, 7);
  return `***${visible}**`;
}

/** Allow only credential-free http(s) URLs with no control characters. */
export function sanitizeHttpUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (parsed.username !== "" || parsed.password !== "") return "";
    return parsed.href;
  } catch {
    return "";
  }
}

/** Check whether a URL is HTTPS (default port 443) and belongs to one of the allowed host suffixes. */
export function isAllowedHttpsUrl(raw, allowedHosts) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (parsed.port !== "" && parsed.port !== "443") return false;
    if (parsed.username !== "" || parsed.password !== "") return false;
    const host = parsed.hostname.toLowerCase();
    return allowedHosts.some((allowed) => {
      const target = allowed.toLowerCase();
      if (target.startsWith("*.")) {
        const suffix = target.slice(1);
        return host.endsWith(suffix) && host.length > suffix.length;
      }
      return host === target;
    });
  } catch {
    return false;
  }
}
