// The front matter list `stops-search` of the Stores note (ADR 0012 amended 02.12.2026): the id keys (`idKey`) of the rows a radius search added.
// Only these rows can be removed by a later search; a row the user made by hand never gets in, not even when a search fills in its
// coordinates. Only ids, plugin-owned, written through `processFrontMatter` and only this key. Front matter is untrusted: entries that are no
// text are ignored, and an entry that is missing means "the user's row", which is the safe side. Pure, no Obsidian. Tested in tests/stopsMerge.test.ts.

export const SEARCH_KEY = "stops-search";

/** The longest id key kept and the most entries read. */
const ID_MAX = 200;
const LIST_MAX = 5000;

/** The id keys from the front matter object; anything that is not a short text is skipped. */
export function readSearchIds(fm: Record<string, unknown> | undefined): string[] {
  const v = fm?.[SEARCH_KEY];
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string" && !!x && x.length <= ID_MAX).slice(0, LIST_MAX);
}

/** Writes the list into the front matter object (the caller runs it inside `processFrontMatter`); an empty list removes the key. */
export function applySearchIds(fm: Record<string, unknown>, ids: readonly string[]): void {
  if (ids.length) fm[SEARCH_KEY] = [...ids];
  else delete fm[SEARCH_KEY];
}
