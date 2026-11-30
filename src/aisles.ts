// Categories (aisles) of the shopping list page: which shelf of a supermarket an item belongs to, in the order a typical
// German supermarket is walked, and the items of a section grouped that way. The page only shows this; the note is
// not changed. The words come from src/aisleWords.ts. Pure functions without Obsidian, tested in tests/aisles.test.ts.
//
// How a name is matched (rule of thumb: when in doubt "Other", an unknown item is better on its own than on a wrong shelf):
// - The name is folded like ingredient names (src/ingredientWords.ts: case, umlauts, ß) and cut into words; hyphens
//   separate words ("TK-Erbsen"), numbers fall away.
// - A word matches a list entry when it ends in it (German compounds: the last part decides, the longest ending wins:
//   "Tomatenmark" is Konserven, "Kirschtomaten" are Gemüse), also with the usual plural endings; short entries
//   match whole words only. Entries of several words ("peanut butter", "bell pepper") match words in a row.
// - Of all matches the rightmost wins ("olive oil" is oil, "Hühnerbrühe" is broth), and a match before the first comma
//   or bracket beats one after it ("Butter, Margarine ..."). English heads come last, German qualifiers after a comma.
// - Frozen ("TK", "tiefgekühlt", "frozen") and tin or jar ("Dose", "canned", "Glas") override the shelf of the thing.
// - Nothing known: a few animal words at the start of a compound ("Putenstreifen") count as meat, else Other.

import { normalize } from "./ingredientWords";
import { AISLE_WORDS, FROZEN_BEGINNINGS, FROZEN_WORDS, MEAT_BEGINNINGS, TIN_WORDS } from "./aisleWords";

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
const { forms, phrases, keywords } = (() => {
  const forms = new Map<string, Entry>();
  const phrases = new Map<string, AisleId>();
  const derived: [string, Entry][] = [];
  let keywords = 0;
  for (const [aisle, list] of Object.entries(AISLE_WORDS) as [AisleId, string][]) {
    for (const raw of list.split(/[,\n]/)) {
      const flag = /^[=+]/.exec(raw.trim())?.[0];
      const word = fold(raw.trim().replace(/^[=+]/, ""));
      if (!word) continue;
      keywords++;
      if (word.includes(" ")) phrases.set(word, aisle);
      else {
        const compound = flag === "+" || (flag !== "=" && word.length >= 4);
        forms.set(word, { aisle, compound });
        if (compound && flag !== "+") for (const e of ENDINGS) derived.push([word + e, { aisle, compound }]);
      }
    }
  }
  // An entry of its own wins over a form made from another entry.
  for (const [w, e] of derived) if (!forms.has(w)) forms.set(w, e);
  return { forms, phrases, keywords };
})();

/** Number of entries of the word lists (words and phrases, both languages). */
export const KEYWORD_COUNT = keywords;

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

/** The category of an item by its name (see the top of this file for the rules). */
export function aisleOf(name: string): AisleId {
  const hit = CACHE.get(name);
  if (hit) return hit;
  const words = wordsOf(name);
  const texts = words.map((w) => w.text);
  let aisle: AisleId = bestMatch(words) ?? "other";
  if (aisle === "other" && texts.some((t) => MEAT_BEGINNINGS.some((b) => t.startsWith(b)))) aisle = "meat";
  if (texts.some((t) => FROZEN_WORDS.includes(t) || FROZEN_BEGINNINGS.some((b) => t.startsWith(b)))) aisle = "frozen";
  else if (texts.some((t) => TIN_WORDS.includes(t)) && !["drinks", "household", "frozen"].includes(aisle))
    aisle = "cans";
  if (CACHE.size > 2000) CACHE.clear();
  CACHE.set(name, aisle);
  return aisle;
}

export interface AisleGroup<T> {
  aisle: AisleId;
  rows: T[];
}

/** The rows by category in the order of the walk, without empty categories; the rows keep their objects and their order. */
export function groupByAisle<T extends { name: string }>(rows: readonly T[]): AisleGroup<T>[] {
  const groups = new Map<AisleId, T[]>();
  for (const r of rows) {
    const a = aisleOf(r.name);
    const list = groups.get(a);
    if (list) list.push(r);
    else groups.set(a, [r]);
  }
  return AISLES.flatMap((aisle) => (groups.has(aisle) ? [{ aisle, rows: groups.get(aisle) as T[] }] : []));
}
