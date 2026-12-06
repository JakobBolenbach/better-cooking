// Substitutes (issue #369, ADR 0012, owner decision 2026-12-03): a close product on the shelf that prices a line when no real product
// of that name exists, shown in the plan as an estimate ("Ersatz: <product>, geschätzt"). Unlike an alias (src/productAlias.ts, the same
// product under another name) a substitute is a different product, so:
// - A substitute never beats a real match: it is tried only when none of the item's names has a real product at the store, and the
//   planner drops a substitute row when a real usable price stands (`usablePrices` in src/shopPrices.ts, the same rules as for any price, a
//   hand price included): at a store with a real price of its own, or, outside the scope (the chosen stores in the mode "chosen"), at any
//   store; inside the scope it stays while no store of it has a real price. A substitute price is never the best price elsewhere.
// - Two kinds. A table entry names the shelf words of the substitute, met by equal title words, with veto words and an allowlist `only`,
//   like an alias (a bare "Fond" is no entry: its kind is not known). A variant word (light, lactose-free, a red onion for an onion) is a product the
//   matcher already meets with a lower score; a title with it is a substitute for a name that did not ask for it, and is dropped as
//   soon as a product without it exists.
// - A "light" name ("Light Feta") with no light product is priced by the full-fat product, marked like a substitute (`withoutLight`). "light" and
//   "leicht" are one marker (`lightSwaps`); the fetch filters its answers with the same readings (`matchProductsLight`).
// - No request of its own: substitutes are matched in what the catalogs hold. Pure, tested in tests/productSubstitute.test.ts.

import { replaceWith, tableEntries } from "./productAlias";
import { canon } from "./productGuards";
import {
  matchPrepared,
  prepareCatalog,
  prepareItem,
  type CatalogEntry,
  type MatchNeed,
  type MatchProduct,
  type PreparedItem,
  type PreparedProduct,
  type ProductMatch,
} from "./productMatch";

/** The words of the name (all must be in the item), the shelf names it is replaced by, veto words and the allowlist of free words. */
const SUBSTITUTES: readonly { from: string; to: readonly string[]; not?: string; only?: string }[] = [
  { from: "vanillezucker", to: ["vanillinzucker"], not: "bourbon pudding sauce", only: "vanillinzucker" },
  { from: "magerquark", to: ["speisequark magerstufe"], only: "speisequark magerstufe" },
];

const ENTRIES = tableEntries(SUBSTITUTES);

/** The substitutes of a prepared item: the item with the words of an entry put in place of the entry's name; each shelf name is one item. */
export function substituteItems(wanted: PreparedItem): PreparedItem[] {
  return ENTRIES.flatMap((e) =>
    replaceWith(e, wanted.words).map((r) => ({
      ...wanted,
      variants: undefined,
      words: r.words,
      kinds: new Set([...wanted.kinds, ...r.shelf]),
      veto: e.not,
      only: e.only,
    })),
  );
}

const LACTOSE_FREE = /^(?:laktose|lactose)frei\p{L}*$/u;
/** "light" and "leicht" with its endings are one marker (issue #363): a product with either meets a name with either. */
const LIGHT_WORD = /^(?:light|leicht(?:e|er|es|en|em)?)$/;
const RED = /^rot(?:e|er|es|en|em)?$/;

/**
 * Does the product carry a variant word the item did not ask for: "light", "laktosefrei" for any name, "rot" for an onion that names no
 * kind? Such a product is a substitute for the plain name: the matcher meets it (a bonus word costs a little), but it is another product.
 */
export function isVariant(wanted: PreparedItem, p: PreparedProduct): boolean {
  const asksLight = wanted.words.some((w) => LIGHT_WORD.test(w));
  return p.words.some((w, i) => {
    // "leicht löslich" (cocoa) is no light product.
    if (LIGHT_WORD.test(w.raw)) return !asksLight && !p.words[i + 1]?.raw.startsWith("loslich");
    if (LACTOSE_FREE.test(w.raw)) return !wanted.words.includes(w.key) && !wanted.words.includes(canon(w.raw));
    return RED.test(w.raw) && wanted.words.includes("zwiebel") && !wanted.words.includes("rot");
  });
}

/**
 * The item with its light word written the other way ("Light Feta" also as "leicht Feta", "leichter Frischkäse" as "light" and "leicht"),
 * so a product that says "leicht" meets "light" and the other way round. Empty when the item names no light word.
 */
export function lightSwaps(wanted: PreparedItem): PreparedItem[] {
  if (!wanted.words.some((w) => LIGHT_WORD.test(w))) return [];
  return ["light", "leicht"]
    .map((to) => wanted.words.map((w) => (LIGHT_WORD.test(w) ? to : w)))
    .filter(
      (words, i, all) =>
        words.join(" ") !== wanted.words.join(" ") && all.findIndex((x) => x.join() === words.join()) === i,
    )
    .map((words) => ({ ...wanted, words, kinds: new Set(wanted.kinds), variants: undefined }));
}

/**
 * The item without its light word, or undefined when it names none or nothing else ("Light Feta" gives "Feta"; a lone "light" gives
 * nothing, it would match anything). "light" is a bonus word that way (issue #363): a full-fat product may price the line, as an estimate.
 */
export function withoutLight(wanted: PreparedItem): PreparedItem | undefined {
  const words = wanted.words.filter((w) => !LIGHT_WORD.test(w));
  if (words.length === wanted.words.length || !words.length) return undefined;
  return { ...wanted, words, kinds: new Set(wanted.kinds), variants: undefined };
}

/** Every reading under which a product may price the item: as written, the other light spelling, then without the light word. */
export const lightReadings = (wanted: PreparedItem): PreparedItem[] => {
  const plain = withoutLight(wanted);
  return [wanted, ...lightSwaps(wanted), ...(plain ? [plain] : [])];
};

/**
 * The matches of a name among products not prepared yet, light readings included: the first reading that finds a product (a light product
 * before the full-fat one). The fetch filters its search answers with it, so a search for "Light Feta" keeps the full-fat feta the plan
 * may price the line with (the answer is the same, no new request).
 */
export function matchProductsLight<T extends MatchProduct>(
  name: string,
  products: readonly T[],
  limit: number,
  need?: MatchNeed<T>,
): ProductMatch<T>[] {
  const ready = prepareCatalog(products);
  for (const reading of lightReadings(prepareItem(name, need?.unit))) {
    const found = matchPrepared(reading, ready, limit, need);
    if (found.length) return found;
  }
  return [];
}

/** What the names of an item found at one store: the matches, the item they were matched for and whether they are substitutes. */
export interface Found<T extends MatchProduct> {
  wanted: PreparedItem;
  auto: ProductMatch<T>[];
  substitute: boolean;
}

/**
 * The first names that find a real product win (the main name, then its alternatives). A real product counts only when `usable` says the
 * store can price the need with it; real products none of which is usable are the last resort (the line stays unpriced as before). Without
 * one: the first name whose matches are all variants (they are marked), then a table substitute of any name. Variants are left out before
 * the score bands are counted, so one never pushes a real product out of the top bands.
 */
export function matchSubstituting<T extends MatchProduct>(
  names: readonly PreparedItem[],
  ready: readonly CatalogEntry<T>[],
  need: MatchNeed<T>,
  limit: number,
  usable: (p: T) => boolean = () => true,
): Found<T> {
  let variant: Found<T> | undefined;
  let unusable: Found<T> | undefined;
  for (const wanted of names.flatMap((n) => [n, ...lightSwaps(n)])) {
    const real = matchPrepared(wanted, ready, limit, { ...need, skip: (_, p) => isVariant(wanted, p) });
    if (real.some((m) => usable(m.product))) return { wanted, auto: real, substitute: false };
    if (real.length && !unusable) unusable = { wanted, auto: real, substitute: false };
    if (variant) continue;
    const found = matchPrepared(wanted, ready, limit, { ...need, skip: (_, p) => !isVariant(wanted, p) });
    if (found.length) variant = { wanted, auto: found, substitute: true };
  }
  if (variant?.auto.some((m) => usable(m.product))) return variant;
  for (const name of names)
    for (const wanted of substituteItems(name)) {
      const auto = matchPrepared(wanted, ready, limit, need);
      if (auto.some((m) => usable(m.product))) return { wanted, auto, substitute: true };
    }
  for (const name of names) {
    const wanted = withoutLight(name);
    const auto = wanted && matchPrepared(wanted, ready, limit, need);
    if (wanted && auto?.some((m) => usable(m.product))) return { wanted, auto, substitute: true };
  }
  return unusable ?? variant ?? { wanted: names[0], auto: [], substitute: false };
}
