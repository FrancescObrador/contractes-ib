/** Lowercase without accents or the Catalan middle dot ("Col·legi" -> "collegi"). */
const fold = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f\u00b7]/g, "").toLowerCase();

/** Match when every word of the query appears in the fields, in any order. */
export function searchMatcher(query: string): (...fields: string[]) => boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return (...fields) => {
    const text = fold(fields.join("\n"));
    return words.every((word) => text.includes(word));
  };
}
