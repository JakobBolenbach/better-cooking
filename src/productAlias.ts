// One-way aliases for the matcher (issue #346): a recipe name and the shelf name of the same product differ ("Parmesan" is
// "Parmigiano Reggiano" on the shelf). Only true synonyms stand here, never a substitute (vanilla sugar for vanilla, quark by fat level: src/productSubstitute.ts).
// The table is read in one direction, recipe to shelf, and only by the matcher; the list's identity (SYNONYMS in src/ingredientKey.ts)
// is not touched. The shelf words of an alias must be met by an equal title word (no compound: "Büffelmozzarella", "Trinkkakaopulver").
// A free word beside them is not asked for its place, so every alias has its own veto words: a title with one of them as a word
// is another product ("Mozzarella di Bufala", "Instant Kakaopulver", "Panko Paniermehl"). A veto word also stops a compound that
// begins with it ("Pizzakäse", "Trinkschokolade"). An alias with `only` is stricter: any other free word rules the title out. Veto and `only` hold for the item's own reading too (a title with "Fior di Latte" and "gerieben"). Pure, tested in tests/productAlias.test.ts.

import { canon } from "./productGuards";

/** The words of the recipe name (all must be in the item) and the shelf names it may be bought as (each a word list met exactly). */
const ALIASES: readonly { from: string; to: readonly string[]; not?: string; only?: string }[] = [
  { from: "parmesan", to: ["parmigiano reggiano"] },
  { from: "trockenhefe", to: ["trockenbackhefe"] },
  {
    from: "backkakao",
    to: ["kakaopulver"],
    not: "instant trink loslich getrank drink schoko zucker gezuckert haltbar",
    only: "backkakao kakaopulver kakao pulver stark schwach entolt",
  },
  { from: "semmelbrosel", to: ["paniermehl"], not: "panko" },
  { from: "hahnchenbrustfleisch", to: ["hahnchenbrust", "hahnchenbrustfilet"] },
  { from: "extra vergine", to: ["nativ extra"] },
  {
    from: "fior di latte",
    to: ["mozzarella"],
    not: "bufala buffel gerieben geraspelt raspel reibe pizza scheibe block stange stick",
    only: "mini kugel kugeln klassisch italienisch fior di latte mozzarella",
  },
];

/** Units in which a recipe asks for cocoa as a powder ("2 EL Kakao", "30 g Kakao"): spoons and weights, never a volume or no unit. */
const COCOA_UNITS = /^(el|tl|tbsp|tsp|essloffel|teeloffel|g|gramm|kg)$/u;

/**
 * "Kakao" with a spoon or a weight is baking cocoa ("Backkakao", the alias to "Kakaopulver" with its veto and `only` words), so a
 * long-life cocoa drink ("Haltbarer Kakao") no longer fits it. Without a unit, or with a volume, "Kakao" may be the drink: unchanged.
 */
function asBakingCocoa(words: readonly string[], unit?: string): readonly string[] {
  const folded = unit?.trim().toLowerCase().replace(/ß/gu, "ss").normalize("NFD").replace(/\p{M}/gu, "");
  if (!folded || !words.includes("kakao") || !COCOA_UNITS.test(folded)) return words;
  return words.map((w) => (w === "kakao" ? "backkakao" : w));
}

/** One row of a replacement table, words normalized like the matcher's words (`canon`). */
export interface TableEntry {
  from: string[];
  to: string[][];
  not: string[];
  only?: string[];
}

/** The shared reading of a table of `{ from, to, not, only }` rows (aliases here, substitutes in src/productSubstitute.ts). */
export function tableEntries(
  table: readonly { from: string; to: readonly string[]; not?: string; only?: string }[],
): TableEntry[] {
  const keys = (text: string): string[] => text.split(" ").map((w) => canon(w) || w);
  return table.map((a) => ({
    from: keys(a.from),
    to: a.to.map(keys),
    not: a.not ? keys(a.not) : [],
    only: a.only ? keys(a.only) : undefined,
  }));
}

/** The words with an entry's name put in place by each of its shelf names (`shelf` is the shelf name); empty when the entry does not apply. */
export function replaceWith(entry: TableEntry, words: readonly string[]): { words: string[]; shelf: string[] }[] {
  if (!entry.from.every((w) => words.includes(w))) return [];
  const rest = words.filter((w) => !entry.from.includes(w));
  return entry.to.map((shelf) => ({ words: [...rest, ...shelf], shelf }));
}

const ENTRIES = tableEntries(ALIASES);

/**
 * The item's words with an alias put in place of the words it replaces: one list per alias and shelf name; empty when no alias
 * applies. `exact` are the shelf words of the alias, met by an equal title word only; `veto` are words that make a title another product.
 */
export function aliasVariants(
  words: readonly string[],
  unit?: string,
): { words: string[]; exact: string[]; veto: string[]; only?: string[] }[] {
  const read = asBakingCocoa(words, unit);
  return ENTRIES.flatMap((e) =>
    replaceWith(e, read).map((r) => ({ words: r.words, exact: r.shelf, veto: e.not, only: e.only })),
  );
}
