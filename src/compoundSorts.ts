// Which prefix in front of an item word still names the item ("Weizenmehl" is "Mehl", "Puderzucker" and "Lauchzwiebeln" are not).
// The one rule of the matcher (src/productMatch.ts) and of the source notes (src/ingredientTail.ts). Built on first use: this file is
// reached through src/ingredientKey.ts, which it needs itself.

import { ingredientKey } from "./ingredientKey";
import { normalize, SORTS, tail } from "./ingredientWords";
import { DIFFERENT_PARTS, KIND_STEMS, MATCH_SORTS, SHORT_SORTS } from "./productMatchWords";

/** Stems of kinds ("Knoblauch") and parts that name another thing ("Puder", "Lauch"), folded. */
export const STEMS = KIND_STEMS.map(normalize);
const DIFFERENT = DIFFERENT_PARTS.map(normalize);

interface SortList {
  head: string;
  firsts: string[];
}
let lists: { short: SortList[]; sorts: SortList[] } | undefined;

function sortLists(): { short: SortList[]; sorts: SortList[] } {
  const make = ([head, firsts]: [string, string[]]): SortList => ({
    head: tail(ingredientKey(head)),
    firsts: firsts.map(normalize),
  });
  lists ??= { short: SHORT_SORTS.map(make), sorts: [...SORTS, ...MATCH_SORTS].map(make) };
  return lists;
}

/** The word of the item meets a word of the product that ends with it: is the prefix in front one the item takes? */
export function prefixAllowed(item: string, prefix: string): boolean {
  const { short, sorts: all } = sortLists();
  if (item.length < 4) return short.some((s) => s.head === item && s.firsts.some((f) => prefix.startsWith(f)));
  // An item with a list of sorts takes only those, the whole prefix must be one of them ("Weizenvollkorn" is none).
  // The lists of cook-from-home and of the matcher for one head add up ("Paprika": spitz, gemüse and rosen).
  const sorts = all.filter((s) => s.head === item);
  if (sorts.length) return sorts.some((s) => s.firsts.includes(prefix));
  // "Knoblauch" is no "Lauch" although its kind stem is the whole word; "Lauchzwiebeln", "Süßkartoffeln", "Puderzucker" name another thing.
  const whole = prefix + item;
  return !DIFFERENT.some((x) => whole.startsWith(x)) && !STEMS.some((x) => whole.startsWith(x));
}

/** Is `product` a compound of `head` that the matcher takes as the same thing ("Himbeeressig" for "Essig")? */
export function closerForm(head: string, product: string): boolean {
  const item = tail(ingredientKey(head)) || normalize(head);
  const word = tail(ingredientKey(product) || normalize(product));
  return (
    item.length >= 2 &&
    word.length - item.length >= 4 &&
    word.endsWith(item) &&
    prefixAllowed(item, word.slice(0, word.length - item.length))
  );
}
