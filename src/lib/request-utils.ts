/**
 * Shared HTTP request, parameter parsing, and CSV escaping helpers.
 */

export const MAX_SEARCH_LENGTH = 100;
export const MAX_PAGE = 500;
export const MAX_NIFS = 30;
export const MAX_NIF_WINDOWS = 30;

/** Normalize a Next.js query param that may be repeated (`string | string[]`). */
export function firstParam(
  value: string | string[] | undefined | null
): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return typeof value === "string" ? value : "";
}

/** Decode a URL path segment safely, rejecting malformed encoding and control characters. */
export function safeDecodeURIComponent(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value);
    if (/[\u0000-\u001f\u007f]/.test(decoded)) return null;
    return decoded;
  } catch {
    return null;
  }
}

/** Parse a positive 1-indexed page parameter bounded by [1, maxPage]. */
export function parseSafePage(
  raw: string | string[] | null | undefined,
  maxPage = MAX_PAGE
): number {
  const value = firstParam(raw);
  if (!/^\d+$/.test(value.trim())) return 1;
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(parsed, maxPage);
}

/** Parse a positive limit parameter bounded by [1, maxLimit]. */
export function parseSafeLimit(
  raw: string | string[] | null | undefined,
  defaultLimit = 50,
  maxLimit = 100
): number {
  const value = firstParam(raw);
  if (!/^\d+$/.test(value.trim())) return defaultLimit;
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return defaultLimit;
  return Math.min(parsed, maxLimit);
}

/** Trim and cap free-text search/filter query parameters. */
export function sanitizeSearchParam(
  raw: string | string[] | null | undefined,
  maxLen = MAX_SEARCH_LENGTH
): string {
  return firstParam(raw).trim().slice(0, maxLen);
}

/** Prototype-safe lookup from a plain record map. */
export function pickFromRecord<T>(
  map: Record<string, T>,
  key: string | undefined
): T | undefined {
  if (!key || !Object.hasOwn(map, key)) return undefined;
  return map[key];
}

/**
 * Neutralize spreadsheet formula injection (including standalone leading tabs/CR
 * and whitespace before formula triggers) and RFC-4180 quote a CSV cell.
 * Allows strictly valid signed numbers (e.g. -123.45) without prefixing a quote.
 */
export function csvEscape(value: unknown): string {
  if (value == null || (typeof value === "number" && !Number.isFinite(value))) {
    return "";
  }
  const raw = String(value);
  const isSignedNumber = /^-?\d+(?:\.\d+)?$/.test(raw);
  const neutralized =
    !isSignedNumber &&
    /^(?:[\s\u0000-\u001f\u007f\u200b\ufeff]*[=+\-@|]|[\t\r])/.test(raw)
      ? `'${raw}`
      : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
