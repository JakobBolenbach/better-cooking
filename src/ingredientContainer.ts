// Containers and packaging in the comma tail of a list name (split out of src/ingredientKey.ts): "Tomaten, aus der Dose" keeps the can as
// a word, "Geflügelfond, aus dem Glas" drops it (stock is sold in a jar anyway), a line cut off at the article ("Tomaten, aus der") is read
// as the can again. Also the unit words and the place where a use ("für", "pro") starts. Pure.
import {
  ARTICLE_WORDS,
  CONTAINER_WORDS,
  PACKAGED_WORDS,
  PREPOSITIONS,
  USE_WORDS,
  foldedSet,
  normalize,
} from "./ingredientWords";
import { FIXED_PAIRS, UNITS, UNIT_FORMS } from "./units";

const TAIL = foldedSet(...USE_WORDS);
const PREPOSITION = foldedSet(...PREPOSITIONS);
const ARTICLES = foldedSet(...ARTICLE_WORDS);
const CONTAINERS = foldedSet(...CONTAINER_WORDS);

/** Only after a comma or in brackets: units of an amount ("(1 stick)", "(ca. 4 Tassen)"), size and function words. */
export const UNIT_WORDS = foldedSet(
  ...UNITS.map((u) => u.replace(".", "")),
  ...Object.values(UNIT_FORMS),
  ...FIXED_PAIRS.flat(),
);

export const isContainerWord = (w: string): boolean => CONTAINERS.has(w);

/**
 * Where a use starts in these words (from `min` on): the first use word. "je" is one only in front of an amount with a unit ("je 100 g")
 * or "nach"/"Portion"; "(je 1 rote und 1 gelbe)" names kinds, there "je" is a filler.
 */
export function useIndex(ws: string[], min = 0): number {
  // "sind zu weich": after a verb "zu" is a degree word of a note ("zu bevorzugen" too), not the start of a use.
  const degree = (i: number) => ws[i] === "zu" && /^(?:ist|sind|wird|werden|is|are)$/u.test(ws[i - 1] ?? "");
  const amount = (i: number) => /^\d/u.test(ws[i + 1] ?? "") && UNIT_WORDS.has(ws[i + 2] ?? "");
  return ws.findIndex(
    (w, i) =>
      i >= min &&
      TAIL.has(w) &&
      !degree(i) &&
      (w !== "je" || amount(i) || /^(?:nach|portion|person)/u.test(ws[i + 1] ?? "")),
  );
}

/** The container a cut-off tail stands for: "der"/"einer" is a "Dose", "dem"/"einem" and "im" a "Glas". */
const GUESSED: Record<string, string> = { der: "Dose", einer: "Dose", dem: "Glas", einem: "Glas" };

/** A word of a comma tail that counts: as written (`raw`), as the key reads it (`word`), and its place among all the words of the tail (`at`). */
export interface CountedWord {
  raw: string;
  word: string;
  at: number;
}

/**
 * A line written before containers were kept ends in "Tomaten, aus der" (the container word fell away as a unit). It is read as the
 * container its article says, so it stays the same ingredient as the line written now ("aus der Dose") and a recipe can still be taken off it.
 * Only when nothing but articles followed the preposition in the text: "aus der Packung" lost a unit word, that is no can.
 */
export function withGuessedContainer(counted: readonly CountedWord[], plain: readonly string[]): string[] {
  const raws = counted.map((c) => c.raw);
  const at = counted.findIndex((c) => ["aus", "in", "im", "from"].includes(c.word));
  if (at < 0) return raws;
  const rest = plain.slice(counted[at].at + 1).filter(Boolean);
  if (!rest.every((w) => ARTICLES.has(w))) return raws;
  const guessed = counted[at].word === "im" && !rest.length ? "Glas" : rest.length === 1 ? GUESSED[rest[0]] : undefined;
  return guessed ? [...raws, guessed] : raws;
}

/**
 * Where a "source" phrase ends that names a pack and no container: "aus der Packung", "aus dem Becher", "aus dem Würfel" (a preposition,
 * articles, a unit word that is no can or jar) say where it comes from, not what it is. The index of the unit word, or -1.
 */
export function sourceEnd(plain: readonly string[], i: number): number {
  if (!PREPOSITION.has(plain[i] ?? "")) return -1;
  let j = i + 1;
  while (ARTICLES.has(plain[j] ?? "")) j++;
  return UNIT_WORDS.has(plain[j] ?? "") && !CONTAINERS.has(plain[j]) ? j : -1;
}

/** The things sold packaged anyway, folded like the words they are compared with. */
const PACKAGED = PACKAGED_WORDS.map(normalize);

/** Does the noun of the name end in one of them, with a plural ending at most ("Gemüsebrühe", "Bratensoße", "Fonds"; "Stockfisch", "Fondant" do not)? */
export const isPackaged = (core: string[]): boolean =>
  core.some((w) => PACKAGED.some((p) => ["", "n", "s", "e"].some((end) => w.endsWith(p + end))));

/** Does the word at `i` stand right behind a preposition (and an article)? */
export const behindPreposition = (plain: string[], i: number): boolean =>
  PREPOSITION.has(plain[i - 1] ?? "") || (ARTICLES.has(plain[i - 1] ?? "") && PREPOSITION.has(plain[i - 2] ?? ""));

/**
 * "aus dem Glas", "from a jar" behind a thing that is sold packaged anyway (stock, sauce): a preposition with an article and nothing
 * more (or alone, when the container word fell away as a unit) says where it comes from, not what it is; it goes. "vom Rind" stays a kind.
 */
export function cutAtContainer(counted: readonly CountedWord[], plain: readonly string[]): string[] {
  const at = counted.findIndex(({ word, at: i }, n) => {
    if (!PREPOSITION.has(word)) return false;
    const rest = plain.slice(i + 1).filter((w) => w && !ARTICLES.has(w));
    return n === counted.length - 1 || rest.every((w) => CONTAINERS.has(w) || UNIT_WORDS.has(w));
  });
  return (at >= 0 ? counted.slice(0, at) : counted).map((c) => c.raw);
}
