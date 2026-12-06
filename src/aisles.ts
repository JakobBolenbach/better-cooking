// Categories (aisles) of the shopping list page: which shelf of a supermarket an item belongs to, in the order a typical
// German supermarket is walked, and the items of a section grouped that way. The page only shows this; the note is
// not changed. The words come from src/aisleWords.ts. Pure functions without Obsidian, tested in tests/aisles.test.ts.
//
// How an item is matched (rule of thumb: when in doubt "Other", an unknown item is better on its own than on a wrong shelf):
// - The name is folded like ingredient names (src/ingredientWords.ts: case, umlauts, ß) and cut into words; hyphens
//   separate words ("TK-Erbsen"). Numbers are words that match nothing.
// - The name ends at the first preposition or use word ("Thunfisch in Öl" is tuna, "Öl zum Anbraten" is oil), like
//   an ingredient name in src/cookFromHome.ts (PREPOSITIONS, USE_WORDS); frozen and tin words are still read behind it.
// - A word matches a list entry when it ends in it (German compounds: the last part decides, the longest ending wins:
//   "Tomatenmark" is Konserven, "Kirschtomaten" are Gemüse), also with the usual plural endings; short entries
//   match whole words only. Entries of several words ("peanut butter", "bell pepper") match words in a row.
// - Of all matches the rightmost wins ("olive oil" is oil, "Hühnerbrühe" is broth), and a match before the first comma
//   or bracket beats one after it ("Butter, Margarine ..."). English heads come last, German qualifiers after a comma.
// - Frozen ("TK", "tiefgekühlt", "frozen") overrides the shelf. So do tin and jar: the words "Dose", "canned", "Glas",
//   "Dosen-…" in the name and the unit of the line ("1 Dose Tomaten", "2 cans corn"), except for drinks and household.
//   A cube of yeast is fresh yeast. A herb or spice in teaspoons or pinches is the dried one ("1 TL Paprika").
// - Nothing known: a few animal words at the start of a compound ("Putenstreifen") count as meat, else Other.

import { normalize, PREPOSITIONS, USE_WORDS } from "./ingredientWords";
import { ingredientKey } from "./ingredientKey";
import { isMassForm, isSpicePaprikaKey } from "./processedWords";
import { parseAmount, titleAmount } from "./shopAmount";
import { baseUnit } from "./units";
import {
  AISLE_WORDS,
  DRIED_WHEN_SPOONED,
  FROZEN_BEGINNINGS,
  FROZEN_WORDS,
  MEAT_BEGINNINGS,
  PAPRIKA_FRESH_BEGINNINGS,
  SPOON_UNITS,
  TIN_BEGINNINGS,
  TIN_UNITS,
  TIN_WORDS,
  TOMATO_TIN_PHRASES,
} from "./aisleWords";

/** In the order of the walk through the store; "other" is last. */
export const AISLES = [
  "produce",
  "bakery",
  "dairy",
  "meat",
  "dry",
  "cans",
  "spices",
  "sweets",
  "frozen",
  "drinks",
  "household",
  "other",
] as const;
export type AisleId = (typeof AISLES)[number];

interface Entry {
  aisle: AisleId;
  /** May be the end of a longer word (a compound), not only a whole word. */
  compound: boolean;
}

/** Endings of plural and declined forms behind an entry ("Tomate" → "Tomaten", "Ei" → "Eier" is its own entry). */
const ENDINGS = ["n", "en", "e", "s", "es", "er"];

const fold = (s: string) =>
  normalize(s)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Word forms (whole words and word ends) and phrases of the lists, built once. */
const { forms, phrases, keywords, conflicts } = (() => {
  const forms = new Map<string, Entry>();
  const phrases = new Map<string, AisleId>();
  const derived = new Map<string, Entry>();
  const conflicts: string[] = [];
  let keywords = 0;
  const note = (map: Map<string, Entry>, word: string, e: Entry) => {
    const old = map.get(word);
    if (old && old.aisle !== e.aisle) conflicts.push(`${word}: ${old.aisle} / ${e.aisle}`);
    else if (!old) map.set(word, e);
  };
  for (const [aisle, list] of Object.entries(AISLE_WORDS) as [AisleId, string][]) {
    for (const raw of list.split(/[,\n]/)) {
      const flag = /^[=+]/.exec(raw.trim())?.[0];
      const word = fold(raw.trim().replace(/^[=+]/, ""));
      if (!word) continue;
      keywords++;
      if (word.includes(" ")) phrases.set(word, aisle);
      else {
        const compound = flag === "+" || (flag !== "=" && word.length >= 4);
        note(forms, word, { aisle, compound });
        if (compound && flag !== "+") for (const e of ENDINGS) note(derived, word + e, { aisle, compound });
      }
    }
  }
  for (const p of TOMATO_TIN_PHRASES) phrases.set(fold(p), "cans");
  // An entry of its own wins over a form made from another entry; two forms made from different entries must agree.
  for (const [w, e] of derived) if (!forms.has(w)) forms.set(w, e);
  return { forms, phrases, keywords, conflicts };
})();

/** Number of entries of the word lists (words and phrases, both languages; not the generated tin phrases for tomatoes). */
export const KEYWORD_COUNT = keywords;
/** Forms that two entries of different shelves both make (listed so a test can say there are none). */
export const FORM_CONFLICTS: readonly string[] = conflicts;

const set = (words: string[]) => new Set(words.map(fold));
const FROZEN = set(FROZEN_WORDS);
const TIN = set(TIN_WORDS);
const TIN_UNIT = set(TIN_UNITS);
const SPOONS = set(SPOON_UNITS);
const DRIED = set(DRIED_WHEN_SPOONED);
const PAPRIKA_FRESH = PAPRIKA_FRESH_BEGINNINGS.map(fold);

/** Pack weight from which Paprika with a seasoning word is a pack of the fresh pod ("Paprika süß aus Spanien 500 g"), not a spice jar; a jar or refill bag is below. */
const FRESH_PACK_GRAMS = 250;

/** Stands for a pack that is the sign of fresh goods: loose goods ("per kg", whatever the title says) and "je Stück" without a weight in the title (see `packGrams`). Above any `FRESH_PACK_GRAMS`. */
const FRESH_SIGN_GRAMS = Infinity;

/** The grams of a pack as `parseAmount` reads it, `FRESH_SIGN_GRAMS` for loose goods, or undefined (no weight, or a volume). */
function gramsOf(pack: NonNullable<ReturnType<typeof parseAmount>>): number | undefined {
  if (pack.loose) return FRESH_SIGN_GRAMS;
  if (!pack.unit) return undefined;
  const [base, factor] = baseUnit(pack.unit);
  return base === "g" ? pack.size * factor : undefined;
}

/**
 * The pack the aisle reads: "je Stück" in the pack field is a whole pack of unknown content, so a weight in grams in the title ("500 g", "0,25 kg") replaces it (as `withTitledPack` does); in every other case the field stays as it is.
 * The one place of this rule: the product match calls it once for the whole title, so each part of a title with "oder" gets the same pack.
 */
export function aislePack(name: string, pack: string | undefined): string | undefined {
  if (!pack || !parseAmount(pack)?.perPiece) return pack;
  const title = titleAmount(name);
  const read = title ? parseAmount(title) : null;
  return title && read && !read.loose && gramsOf(read) !== undefined ? title : pack;
}

/**
 * The pack weight of a line: the pack field of the shop first (read as an Amount column, "je Stück" replaced by a weight of the title, see `aislePack`), else the title ("500 g", "0,25 kg").
 * "je Stück" without a weight in the title is the sign of fresh goods.
 */
function packGrams(name: string, pack: string | undefined): number | undefined {
  const used = aislePack(name, pack);
  const field = used ? parseAmount(used) : null;
  const fromField = field && !field.perPiece ? gramsOf(field) : undefined;
  if (fromField !== undefined) return fromField;
  const title = titleAmount(name);
  const read = title ? parseAmount(title) : null;
  const fromTitle = read ? gramsOf(read) : undefined;
  return fromTitle ?? (field?.perPiece ? FRESH_SIGN_GRAMS : undefined);
}

/**
 * Paprika with a powder form (ground, granulated, flakes: always the spice, at any pack size, also "frisch gemahlen") or with a seasoning
 * word (sweet, hot, mild ...: the spice below `FRESH_PACK_GRAMS`), and no sign of the fresh pod (see `PAPRIKA_FRESH_BEGINNINGS`).
 * The words are the folded words of the title; the shared helpers read ingredientKey words, so each word goes through `ingredientKey`
 * ("scharfe" is "scharf") and a compound ending in "paprika" ("Gewürzpaprika") is the head word.
 */
function isSpicePaprika(texts: string[], grams: number | undefined): boolean {
  if (!texts.some((t) => t.endsWith("paprika"))) return false;
  const keys = texts.map((t) => (t.endsWith("paprika") ? "paprika" : ingredientKey(t)));
  if (keys.some(isMassForm)) return true;
  if (texts.some((t) => startsWithAny(t, PAPRIKA_FRESH))) return false;
  return isSpicePaprikaKey(keys) && !(grams !== undefined && grams >= FRESH_PACK_GRAMS);
}
const ENDS = set([...PREPOSITIONS, ...USE_WORDS]);
const startsWithAny = (word: string, list: string[]) => list.some((b) => word.startsWith(b));

interface Word {
  text: string;
  /** After the first comma or bracket. */
  tail: boolean;
}

function wordsOf(name: string): Word[] {
  const cut = name.search(/[,(;]/);
  const parts: [string, boolean][] =
    cut < 0
      ? [[name, false]]
      : [
          [name.slice(0, cut), false],
          [name.slice(cut), true],
        ];
  return parts.flatMap(([text, tail]) =>
    fold(text)
      .split(" ")
      .filter(Boolean)
      .map((w) => ({ text: w, tail })),
  );
}

/** The shelf of the longest known ending of a word, or undefined. */
function endingOf(word: string): AisleId | undefined {
  for (let i = 0; i <= word.length - 2; i++) {
    const e = forms.get(word.slice(i));
    if (e && (i === 0 || e.compound)) return e.aisle;
  }
  return undefined;
}

interface Match {
  aisle: AisleId;
  /** Index of the last word of the match, and how many words it covers. */
  end: number;
  span: number;
  tail: boolean;
}

/** Better match: before the first comma, then further right, then covering more words. */
const better = (a: Match, b: Match): boolean =>
  a.tail !== b.tail ? !a.tail : a.end !== b.end ? a.end > b.end : a.span > b.span;

const MAX_PHRASE = 4;

function bestMatch(words: Word[]): AisleId | undefined {
  let best: Match | undefined;
  const take = (m: Match) => {
    if (!best || better(m, best)) best = m;
  };
  words.forEach((w, i) => {
    const aisle = endingOf(w.text);
    if (aisle) take({ aisle, end: i, span: 1, tail: w.tail });
    for (let len = 2; len <= MAX_PHRASE && i + len <= words.length; len++) {
      const hit = phrases.get(
        words
          .slice(i, i + len)
          .map((x) => x.text)
          .join(" "),
      );
      if (hit) take({ aisle: hit, end: i + len - 1, span: len, tail: w.tail });
    }
  });
  return best?.aisle;
}

const CACHE = new Map<string, AisleId>();

/** The shelf of a thing by its name alone, before frozen, tin and unit are looked at. */
function shelfOf(words: Word[], unit: string, grams?: number): AisleId {
  // "of" ends a name, but "cream of tartar" is a baking ingredient, not cream.
  if (
    words
      .map((w) => w.text)
      .join(" ")
      .includes("cream of tartar")
  )
    return "dry";
  // The name ends at the first preposition ("Thunfisch in Öl"), a word in front of it never does.
  const cut = words.findIndex((w, i) => i > 0 && ENDS.has(w.text));
  const name = cut < 0 ? words : words.slice(0, cut);
  const texts = name.map((w) => w.text);
  let aisle = bestMatch(name) ?? "other";
  if (aisle === "other" && texts.some((t) => startsWithAny(t, MEAT_BEGINNINGS))) aisle = "meat";
  if (SPOONS.has(unit) && aisle === "produce" && texts.some((t) => DRIED.has(t))) aisle = "spices";
  if (aisle === "produce" && isSpicePaprika(texts, grams)) aisle = "spices";
  if (unit === "wurfel" && texts.some((t) => t === "hefe" || t === "yeast")) aisle = "dairy";
  return aisle;
}

/**
 * The category of an item by its name and the unit of its line (see the top of this file for the rules). The unit
 * matters because the list puts "1 Dose" and "1 Glas" into the amount: "1 Dose Erbsen" is a tin, "1 Würfel Hefe" is fresh.
 * `pack` is the pack of a product when the shop gives it in a field of its own ("500 g"); the title is read for it otherwise.
 */
export function aisleOf(name: string, unit?: string, pack?: string): AisleId {
  const key = `${unit ?? ""}\n${pack ?? ""}\n${name}`;
  const hit = CACHE.get(key);
  if (hit) return hit;
  const words = wordsOf(name);
  const texts = words.map((w) => w.text);
  const u = fold(unit ?? "");
  let aisle = shelfOf(words, u, packGrams(name, pack));
  // Frozen wins; a "Tiefkühlbeutel" is a bag.
  if (texts.some((t) => !t.endsWith("beutel") && (FROZEN.has(t) || startsWithAny(t, FROZEN_BEGINNINGS))))
    aisle = "frozen";
  else if (
    aisle !== "drinks" &&
    aisle !== "household" &&
    (TIN_UNIT.has(u) || texts.some((t) => TIN.has(t) || startsWithAny(t, TIN_BEGINNINGS)))
  )
    aisle = "cans";
  if (CACHE.size > 2000) CACHE.clear();
  CACHE.set(key, aisle);
  return aisle;
}

export interface AisleGroup<T> {
  aisle: AisleId;
  rows: T[];
}

/** The rows by category in the order of the walk, without empty categories; the rows keep their objects and their order. */
export function groupByAisle<T extends { name: string; unit?: string }>(rows: readonly T[]): AisleGroup<T>[] {
  const groups = new Map<AisleId, T[]>();
  for (const r of rows) {
    const a = aisleOf(r.name, r.unit);
    const list = groups.get(a);
    if (list) list.push(r);
    else groups.set(a, [r]);
  }
  return AISLES.flatMap((aisle) => (groups.has(aisle) ? [{ aisle, rows: groups.get(aisle) as T[] }] : []));
}
