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
//   "leicht" are one token on both sides (src/lightWord.ts); the fetch filters its answers with the same readings (`matchProductsLight`).
// - No request of its own: substitutes are matched in what the catalogs hold. Pure, tested in tests/productSubstitute.test.ts.

import { replaceWith, tableEntries } from "./productAlias";
import { LIGHT_KEY } from "./lightWord";
import { canon } from "./productGuards";
import {
  matchPrepared,
  prepareCatalog,
  prepareItem,
  reword,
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
const RED = /^rot(?:e|er|es|en|em)?$/;

/**
 * Does the product carry a variant word the item did not ask for: "light", "laktosefrei" for any name, "rot" for an onion that names no
 * kind? Such a product is a substitute for the plain name: the matcher meets it (a bonus word costs a little), but it is another product.
 * "light" is the token of "light" and "leicht" where it means reduced fat (src/lightWord.ts).
 */
export function isVariant(wanted: PreparedItem, p: PreparedProduct): boolean {
  return p.words.some((w) => {
    if (w.key === LIGHT_KEY) return !wanted.words.includes(LIGHT_KEY);
    if (LACTOSE_FREE.test(w.raw)) return !wanted.words.includes(w.key) && !wanted.words.includes(canon(w.raw));
    return RED.test(w.raw) && wanted.words.includes("zwiebel") && !wanted.words.includes("rot");
  });
}

/**
 * The item without its light word, or undefined when it names none or nothing else ("Light Feta" gives "Feta"; a lone "light" gives
 * nothing, it would match anything). "light" is a bonus word that way (issue #363): a full-fat product may price the line, as an estimate.
 * The alias readings of the shorter name are made again ("Light Parmesan" keeps "Parmigiano Reggiano").
 */
export function withoutLight(wanted: PreparedItem): PreparedItem | undefined {
  const words = wanted.words.filter((w) => w !== LIGHT_KEY);
  return words.length === wanted.words.length || !words.length ? undefined : reword(wanted, words);
}

/** The readings of a name in the order a search tries them: as asked (a light product), then without the light word (a full-fat estimate). */
export type LightPhase = "asked" | "plain";

/** The readings of one phase; the phase "plain" is empty for a name without a light word. */
export const lightReadings = (wanted: PreparedItem, phase: LightPhase): PreparedItem[] => {
  if (phase === "asked") return [wanted];
  const plain = withoutLight(wanted);
  return plain ? [plain] : [];
};

/** Does the name carry a light word that can be dropped (has a "plain" phase)? */
export const hasLightPhase = (name: string): boolean => withoutLight(prepareItem(name)) !== undefined;

/**
 * The matches of a name in a prepared catalog: the first reading that finds a product wins (a light product before the full-fat one), or
 * only the readings of `phase`. One order for the plan, the fetch filter and the Aldi sitemap search.
 */
export function matchLight<T extends MatchProduct>(
  name: string,
  ready: readonly CatalogEntry<T>[],
  limit: number,
  need?: MatchNeed<T>,
  phase?: LightPhase,
): ProductMatch<T>[] {
  const wanted = prepareItem(name, need?.unit);
  for (const p of phase ? [phase] : (["asked", "plain"] as const))
    for (const reading of lightReadings(wanted, p)) {
      const found = matchPrepared(reading, ready, limit, need);
      if (found.length) return found;
    }
  return [];
}

/** The same among products not prepared yet: the fetch filters its search answers with it (the answer is the same, no new request). */
export const matchProductsLight = <T extends MatchProduct>(
  name: string,
  products: readonly T[],
  limit: number,
  need?: MatchNeed<T>,
  phase?: LightPhase,
): ProductMatch<T>[] => matchLight(name, prepareCatalog(products), limit, need, phase);

/** What the names of an item found at one store: the matches, the item they were matched for and whether they are substitutes. */
export interface Found<T extends MatchProduct> {
  wanted: PreparedItem;
  auto: ProductMatch<T>[];
  substitute: boolean;
}

/**
 * The first names that find a real product win (the main name, then its alternatives). A product the store cannot price for the need (`usable`,
 * which also holds what the user refused) fills no score band on any path (real names, variants, table substitutes, the name without its light
 * word), so a row found earlier is never pushed out of the bands by newer, better named rows that cannot price the need (#670). The steps: (1) only
 * products that are `usable` and `strict` (not `ai-no`, not a "statt" price) fill bands; (2) `usable` ones; (3) all, the line stays unpriced as before.
 * A step is tried only when the first one scored a product at all. `usable` is asked once per product. Within a step: the first name whose matches
 * are all variants (marked) comes before a table substitute of any name; variants are left out before the bands are counted, so one never pushes
 * a real product out of the top bands.
 */
export function matchSubstituting<T extends MatchProduct>(
  names: readonly PreparedItem[],
  ready: readonly CatalogEntry<T>[],
  need: MatchNeed<T>,
  limit: number,
  usable: (p: T) => boolean = () => true,
  strict: (p: T) => boolean = () => true,
): Found<T> {
  const memo = new Map<T, boolean>();
  const fits = (p: T): boolean => {
    let ok = memo.get(p);
    if (ok === undefined) memo.set(p, (ok = usable(p) && (need.keep?.(p) ?? true)));
    return ok;
  };
  const first = searchNames(names, ready, { ...need, keep: (p) => fits(p) && strict(p) }, limit);
  if (first) return first;
  // Nothing was scored in any path: the later steps would score nothing as well.
  if (memo.size === 0) return { wanted: names[0], auto: [], substitute: false };
  return searchNames(names, ready, { ...need, keep: fits }, limit) ?? searchNames(names, ready, need, limit, true);
}

/** The order of `matchSubstituting` for one filter; the last resort (`any`) gives what was found even when nothing fits. */
function searchNames<T extends MatchProduct>(
  names: readonly PreparedItem[],
  ready: readonly CatalogEntry<T>[],
  need: MatchNeed<T>,
  limit: number,
  any?: false,
): Found<T> | undefined;
function searchNames<T extends MatchProduct>(
  names: readonly PreparedItem[],
  ready: readonly CatalogEntry<T>[],
  need: MatchNeed<T>,
  limit: number,
  any: true,
): Found<T>;
function searchNames<T extends MatchProduct>(
  names: readonly PreparedItem[],
  ready: readonly CatalogEntry<T>[],
  need: MatchNeed<T>,
  limit: number,
  any = false,
): Found<T> | undefined {
  let variant: Found<T> | undefined;
  for (const wanted of names) {
    const real = matchPrepared(wanted, ready, limit, { ...need, skip: (_, p) => isVariant(wanted, p) });
    if (real.length) return { wanted, auto: real, substitute: false };
    if (variant) continue;
    const found = matchPrepared(wanted, ready, limit, { ...need, skip: (_, p) => !isVariant(wanted, p) });
    if (found.length) variant = { wanted, auto: found, substitute: true };
  }
  if (variant) return variant;
  if (any) return { wanted: names[0], auto: [], substitute: false };
  for (const name of names)
    for (const wanted of substituteItems(name)) {
      const auto = matchPrepared(wanted, ready, limit, need);
      if (auto.length) return { wanted, auto, substitute: true };
    }
  for (const name of names) {
    const wanted = withoutLight(name);
    const auto = wanted && matchPrepared(wanted, ready, limit, need);
    if (wanted && auto?.length) return { wanted, auto, substitute: true };
  }
  return undefined;
}
