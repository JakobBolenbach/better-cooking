// Substitutes (issue #369, ADR 0012, owner decision 2026-12-03): a close product on the shelf that prices a line when no real product
// of that name exists, shown in the plan as an estimate ("Ersatz: <product>, geschätzt"). Unlike an alias (src/productAlias.ts, the same
// product under another name) a substitute is a different product, so:
// - A substitute never beats a real match: it is tried only when none of the item's names has a real product at the store, and the plan
//   drops a store's substitute row when any store (or a hand price) has a real price for the item (src/fetchedRows.ts).
// - Two kinds. A table entry names the shelf words of the substitute, met by equal title words, with veto words (never a fish stock for
//   poultry) and an allowlist `only`, like an alias. A variant word (light, lactose-free, a red onion for an onion) is a product the
//   matcher already meets with a lower score; a title with it is a substitute for a name that did not ask for it, and is dropped as
//   soon as a product without it exists.
// - No request of its own: substitutes are matched in what the catalogs hold. Pure, tested in tests/productSubstitute.test.ts.

import { canon } from "./productGuards";
import {
  matchPrepared,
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
  {
    from: "geflugelfond",
    to: ["fond"],
    not: "fisch krebs hummer gemuse wild kalb rind lamm schwein pilz",
    only: "fond klassisch kochfertig",
  },
  {
    from: "huhnerfond",
    to: ["fond"],
    not: "fisch krebs hummer gemuse wild kalb rind lamm schwein pilz",
    only: "fond klassisch kochfertig",
  },
  {
    from: "rinderfond",
    to: ["fond"],
    not: "fisch krebs hummer gemuse wild geflugel huhn hahnchen lamm schwein pilz kalb",
    only: "fond klassisch kochfertig",
  },
];

const keys = (text: string): string[] => text.split(" ").map((w) => canon(w) || w);
const ENTRIES = SUBSTITUTES.map((s) => ({
  from: keys(s.from),
  to: s.to.map(keys),
  not: s.not ? keys(s.not) : [],
  only: s.only ? keys(s.only) : undefined,
}));

/** The substitutes of a prepared item: the item with the words of an entry put in place of the entry's name; each shelf name is one item. */
export function substituteItems(wanted: PreparedItem): PreparedItem[] {
  const out: PreparedItem[] = [];
  for (const { from, to, not, only } of ENTRIES) {
    if (!from.every((w) => wanted.words.includes(w))) continue;
    const rest = wanted.words.filter((w) => !from.includes(w));
    for (const shelf of to)
      out.push({
        ...wanted,
        variants: undefined,
        words: [...rest, ...shelf],
        kinds: new Set([...wanted.kinds, ...shelf]),
        veto: not,
        only,
      });
  }
  return out;
}

const LIGHT = /^(light|(?:laktose|lactose)frei\p{L}*)$/u;
const RED = /^rot(?:e|er|es|en|em)?$/;

/**
 * Does the product carry a variant word the item did not ask for: "light", "laktosefrei" for any name, "rot" for an onion that names no
 * kind? Such a product is a substitute for the plain name: the matcher meets it (a bonus word costs a little), but it is another product.
 */
export function isVariant(wanted: PreparedItem, p: PreparedProduct): boolean {
  return p.words.some((w) => {
    if (LIGHT.test(w.raw)) return !wanted.words.includes(w.key) && !wanted.words.includes(canon(w.raw));
    return RED.test(w.raw) && wanted.words.includes("zwiebel") && !wanted.words.includes("rot");
  });
}

/** What the names of an item found at one store: the matches, the item they were matched for and whether they are substitutes. */
export interface Found<T extends MatchProduct> {
  wanted: PreparedItem;
  auto: ProductMatch<T>[];
  substitute: boolean;
}

/**
 * The first names that find a real product win (the main name, then its alternatives). Without one: the first name whose matches are
 * all variants (they are marked), then a table substitute of any name. Nothing: the first name with no matches.
 */
export function matchSubstituting<T extends MatchProduct>(
  names: readonly PreparedItem[],
  ready: readonly CatalogEntry<T>[],
  need: MatchNeed<T>,
  limit: number,
): Found<T> {
  let variant: Found<T> | undefined;
  for (const wanted of names) {
    const found = matchPrepared(wanted, ready, limit, need);
    const real = found.filter((m) => !isVariant(wanted, preparedOf(ready, m.product)));
    if (real.length) return { wanted, auto: real, substitute: false };
    if (found.length && !variant) variant = { wanted, auto: found, substitute: true };
  }
  if (variant) return variant;
  for (const name of names)
    for (const wanted of substituteItems(name)) {
      const auto = matchPrepared(wanted, ready, limit, need);
      if (auto.length) return { wanted, auto, substitute: true };
    }
  return { wanted: names[0], auto: [], substitute: false };
}

const preparedOf = <T extends MatchProduct>(ready: readonly CatalogEntry<T>[], product: T): PreparedProduct =>
  (ready.find((e) => e.product === product) as CatalogEntry<T>).prepared;
