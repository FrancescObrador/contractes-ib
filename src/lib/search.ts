const MAX_SEARCH_LENGTH = 100;
const MAX_SEARCH_WORDS = 6;

/** Lowercase without accents or the Catalan middle dot ("Col·legi" -> "collegi"). */
export const foldText = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f\u00b7]/g, "").toLowerCase();

/** Extract bounded, deduplicated, folded search tokens from a query string. */
export function searchTokens(query: string): string[] {
  const safe = query.slice(0, MAX_SEARCH_LENGTH);
  return Array.from(new Set(foldText(safe).split(/\s+/).filter(Boolean))).slice(
    0,
    MAX_SEARCH_WORDS
  );
}

/** Match when every word of the query appears in the fields, in any order. */
export function searchMatcher(query: string): (...fields: string[]) => boolean {
  const words = searchTokens(query);
  return (...fields) => {
    const text = foldText(fields.join("\n"));
    return words.every((word) => text.includes(word));
  };
}
