// "What can I cook?" (#249): reads what the user says they have, as free text, often dictated by voice ("Ich hab noch
// ein paar Tomaten, eine halbe Packung Spaghetti und Sahne", "I still have some tomatoes, half a pack of spaghetti and
// cream"). Pure, no AI, nothing leaves the device. Result: the items as short names, one per ingredient.
//
// The text is cut into sentences, clauses ("aber"/"but" and the like) and pieces (comma, "und"/"and", "&", "+", ...).
// A piece is cut at its first preposition like an ingredient name of the shopping list ("Tortellini mit Spinat" is
// "Tortellini"), and the words that are no part of an ingredient fall away: pronouns and verbs ("ich habe noch"), amounts
// and number words ("ein paar", "halbe", "2"), packaging and units ("Packung", "pack of", "g"), where it is ("im
// Kühlschrank"). The rule is the one of the shopping list: a false "you have it" is worse than a miss (src/cookFromHome.ts).
// So a piece that says the opposite is never "there": a negation ("keine Eier", "no eggs", "ohne Milch"), what is needed
// or to buy ("ich brauche Eier", "Milch kaufen"), what is gone ("Eier und Milch sind alle": backwards over the pieces of
// the clause); a piece that says what the user wants to cook ("ich möchte Lasagne machen") is no item either. A negation
// before a name goes on over the following pieces up to "aber"/"but" or the end of the sentence.
// Typos are corrected only against the words of the user's own recipes (`correctTypos`).
import {
  fold,
  CLOSERS,
  TRAILING,
  SENTENCE,
  WANT,
  NEED,
  NEGATORS,
  SUMMARY,
  AFTER,
  AFTER_END,
  CONJUNCTION,
  MISSING,
  WITHOUT,
  POSSESSION,
  BEING_PLURAL,
  STATING,
  BEING_SINGULAR,
  MUCH,
  QUESTION,
  WITH_WORD,
  MARKERS,
  AMOUNT,
  UNIT_WORDS,
  NOUN_UNITS,
  PREPOSITION_WORDS,
  NUMBER,
  PLACE,
  NO_ITEM,
  MUST_GO,
  RAN_OUT,
  GET_MORE,
  ABBREVIATION,
  LATIN,
  JOIN,
  ADDS,
  ADDS_LEAD,
  RESET,
  DETERMINERS,
  GONE_LEAD,
} from "./haveWords";

const tokensOf = (text: string) => text.split(/\s+/).filter(Boolean);

type Kind = "plain" | "want" | "not" | "after" | "missing" | "without";

const wordOf = (t: string) => fold(t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));

/**
 * Does a word of the end of a piece ("ist alle") stand at the end? Yes when no name follows it: only small words, also
 * time, place and degree ("as well", "for now", "seit gestern", "bei uns"). A word of time, place or purpose (`GONE_LEAD`)
 * right after it opens an adverbial, so the marker counts whatever noun follows ("ist aus seit dem Wochenende"; `nameIn`
 * also stops there, so "die Milch ist alle seit der Party" names Milch only). "out of" in front of an article or
 * packaging is a preposition like "aus" ("beans out of a can"). No end:
 * "aus" in front of an article, number, amount or packaging word is a preposition ("Tomaten aus der Dose", "Mais aus
 * Glas", "Kichererbsen aus 1 Dose"), and "alle" in front of a number or amount counts ("Eier, alle 10 Stück"). A name
 * after it ("alle Eier", "aus Spanien") keeps the word a part of the piece.
 */
function atEnd(words: string[], i: number): boolean {
  const rest = words.slice(i + 1);
  const next = rest[0] ?? "";
  const measure = () => AMOUNT.has(next) || NUMBER.test(next) || UNIT_WORDS.has(next);
  if (words[i] === "aus" && (DETERMINERS.has(next) || measure())) return false;
  // "Tomatoes out of a tin", "beans out of a can": "out of" in front of an article or packaging is a preposition like "aus".
  if (words[i] === "out" && next === "of") {
    const after = rest[1] ?? "";
    if (DETERMINERS.has(after) || AMOUNT.has(after) || NUMBER.test(after) || UNIT_WORDS.has(after)) return false;
  }
  if (words[i] === "alle" && measure()) return false;
  if (GONE_LEAD.has(next)) return true;
  return nameIn(rest.join(" ")) === "";
}

/** What a piece is: its first deciding word. */
function kindOf(text: string): {
  kind: Kind;
  at: number;
  possession: boolean;
  much: boolean;
  stated: boolean;
  singular: boolean;
  summary: boolean;
} {
  const words = tokensOf(text).map(wordOf);
  const at = words.findIndex((w, i) => MARKERS.has(w) && (!AFTER_END.has(w) || atEnd(words, i)));
  const possession = words.some((w) => POSSESSION.has(w));
  const much = words.some((w) => MUCH.has(w));
  const stated = words.some((w) => BEING_PLURAL.has(w) || STATING.has(w));
  const singular = words.some((w) => BEING_SINGULAR.has(w) || w === "fehlt");
  // "All" sums up only in front ("all of it", "all gone"); in "the milk is all gone" it only strengthens.
  const summary = words.some((w, i) => SUMMARY.has(w) || (w === "all" && (i === 0 || words[i + 1] === "of")));
  if (at < 0) return { kind: "plain", at, possession, much, stated, singular, summary };
  const w = words[at];
  const kind: Kind = WANT.has(w)
    ? "want"
    : WITHOUT.has(w)
      ? "without"
      : AFTER.has(w) || AFTER_END.has(w)
        ? "after"
        : MISSING.has(w)
          ? "missing"
          : "not";
  return { kind, at, possession, much, stated, singular, summary };
}

const trimmed = (t: string) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * The ingredient name of a piece: its words up to the first preposition or word of use ("Tomaten aus der Dose",
 * "Tortellini mit Spinat", "beef for the burgers"; one in front is dropped), without sentence, amount, packaging and
 * deciding words and closing words ("mir", "too", "komplett"). The end is found on the words as they are, before any is dropped. `stopAtMarker`: it also ends at a
 * negation, a need or a conjunction ("chicken if I have no rice").
 */
function nameIn(text: string, stopAtMarker = false): string {
  const tokens = tokensOf(text);
  const kept: string[] = [];
  let measured = false;
  let gone = false;
  for (const [i, t] of tokens.entries()) {
    const w = wordOf(t);
    if (!w) continue;
    // After a gone marker a word of time, place or purpose opens an adverbial: its nouns are no part of the name.
    if (gone && GONE_LEAD.has(w)) break;
    if (AFTER.has(w) || AFTER_END.has(w)) gone = true;
    if ((w === "of" || w === "von") && measured) continue; // "a pack of spaghetti", "eine Packung von den Spaghetti"
    if (PREPOSITION_WORDS.has(w)) {
      if (kept.length) break;
      continue;
    }
    if (stopAtMarker && (CONJUNCTION.has(w) || NEGATORS.has(w) || NEED.has(w) || WITHOUT.has(w) || MISSING.has(w)))
      break;
    const unit = UNIT_WORDS.has(w) && !(i === tokens.length - 1 && NOUN_UNITS.has(w));
    if (MARKERS.has(w) || SENTENCE.has(w) || CLOSERS.has(w) || AMOUNT.has(w) || NUMBER.test(trimmed(t)) || unit) {
      measured = true;
    } else {
      measured = false;
      kept.push(trimmed(t));
    }
  }
  return kept.join(" ");
}

interface Piece {
  text: string;
  /** The piece is not "there": negated, needed, gone or wanted. */
  out: boolean;
  /** The piece has a verb of having of its own. */
  possession: boolean;
  /** The piece says "sind"/"are", "noch"/"still" or "there's": a statement of its own that "gone" does not reach over. */
  stated: boolean;
  /** The piece was added to the one before with "und"/"and", "&" or "+", not with a comma: it belongs to that list. */
  joined: boolean;
}

/**
 * Is piece `j` a statement of its own that is still true, or an addition to one with "und", that a "gone" at piece `t`
 * does not reach over? A piece that is out itself (negated, gone, needed) states nothing. With `possessionOnly` only a
 * verb of having counts, a "sind"/"noch" statement does not.
 */
function standsApart(
  pieces: Piece[],
  j: number,
  t: number,
  start: number,
  joinedT: boolean,
  possessionOnly = false,
): boolean {
  // The "und" list the "gone" piece belongs to ("Milch und Mehl sind alle") is no addition to a statement before it.
  let head = t;
  if (joinedT) for (head = t - 1; head > start && pieces[head].joined; head--);
  for (let k = j; k >= start; k--) {
    const p = pieces[k];
    if (!p.out && (p.possession || (!possessionOnly && p.stated))) return true;
    if (!pieces[k].joined || k >= head) return false;
  }
  return false;
}

/**
 * Does a name or a closing word stand after the marker ("mir fehlt Mehl", "Milch fehlt mir", "the milk is gone too")?
 * Then the piece is a statement of its own and the "gone" is about it alone. Fillers (`TRAILING`: jetzt, now, schon)
 * may follow the closing word ("fehlt mir jetzt") but do not close by themselves: a marker at the very end ("Milch
 * fehlt", "Milch fehlt jetzt") is not a statement of its own; and a closing word in front of it ("ist leider alle")
 * does not count, which reads cautiously: more is gone. Nouns after a word of time, place or purpose
 * (`GONE_LEAD`: "seit der Party") are no name and do not close the piece, as in `atEnd` and `nameIn`.
 */
function closesItself(text: string, at: number): boolean {
  if (at < 0) return false;
  const rest = tokensOf(text).slice(at + 1);
  // A word of time, place or purpose opens an adverbial: what follows it is no name ("alle wegen der Party"), as in atEnd.
  const lead = rest.findIndex((t) => GONE_LEAD.has(wordOf(t)));
  const after = lead < 0 ? rest : rest.slice(0, lead);
  const words = after.map(wordOf).filter(Boolean);
  const closes = words.some((w) => CLOSERS.has(w)) && words.every((w) => CLOSERS.has(w) || TRAILING.has(w));
  return closes || (words.length > 0 && nameIn(after.join(" ")) !== "");
}

/** "Gone" without a name ("das ist alle", "it's gone"): the last named piece before it, also in an earlier clause. */
function dropLastNamed(out: Piece[]): void {
  for (let j = out.length - 1; j >= 0; j--)
    if (nameIn(out[j].text) !== "") {
      out[j].out = true;
      return;
    }
}

/**
 * "Milch ist alle", "Milch fehlt" at piece `out.length` of the clause that starts at `start`. Both are about that one
 * name, but only after a statement of its own in the clause that is still true ("sind noch Eier und Butter, Milch ist
 * alle") and when the piece closes itself; a bare list stays one ("Eier und Milch ist alle") and so does a summing-up
 * word ("beides ist alle"). An "und" piece in the singular ("Eier, Milch und Butter ist alle") is part of a list: it
 * reaches over statements too, but stops at a verb of having, rather than count something falsely as there. "Sind
 * alle" and "fehlen" always reach back over the pieces, up to a statement or a verb of having.
 */
function dropGone(out: Piece[], start: number, text: string, k: ReturnType<typeof kindOf>, joined: boolean): void {
  const anchored = out.slice(start).some((p) => (p.possession || p.stated) && !p.out);
  const own = k.singular && anchored && !k.summary && !joined && closesItself(text, k.at);
  const listed = k.singular && joined && !k.summary;
  for (let j = out.length - 1; !own && j >= start && !standsApart(out, j, out.length, start, joined, listed); j--)
    out[j].out = true;
  // The same thing named in an earlier clause ("... mit Milch kochen, aber Milch ist alle") is gone too.
  const name = nameIn(text);
  if (name) for (const p of out) if (fold(nameIn(p.text)) === fold(name)) p.out = true;
}

/**
 * The pieces of one clause. A negation or need goes on over the pieces after it, and "gone" reaches back over the pieces
 * before it (see `dropGone`). Both stop at a piece with a verb of having of its own ("Nudeln habe ich, Eier sind
 * alle"). A piece without a name does not end the reach ("äh", "um"); one that says "I do not have" without a name
 * goes on ("Was ich nicht habe, sind Eier"), "nicht viel" does not. In a question ("Was kann ich mit Eiern kochen?")
 * what "mit"/"with" names, and the plain pieces and wishes after it, are at home, until a negation, a need or a "gone"
 * ends it.
 */
function clausePieces(clause: string, out: Piece[]): void {
  const start = out.length;
  const asking = QUESTION.test(clause);
  let carry = false;
  let withOpen = false;
  const parts = clause.split(JOIN);
  for (let n = 0; n < parts.length; n += 2) {
    // "Eier, Milch, und Butter" (comma before "und", as dictated or in English): the "und" word is no part of the name.
    const lead = ADDS_LEAD.exec(parts[n]);
    const text = lead ? parts[n].slice(lead[0].length) : parts[n];
    const joined = lead !== null || (n > 0 && ADDS.has(parts[n - 1].trim().toLowerCase()));
    const k = kindOf(text);
    const { kind, at, possession, stated } = k;
    const named = nameIn(text) !== "";
    if (kind === "after" && !named && !k.summary) dropLastNamed(out);
    else if (kind === "after" || kind === "missing") dropGone(out, start, text, k, joined);
    const withAt = asking && WITH_WORD.test(` ${text} `) && (kind === "want" || kind === "plain");
    if (withAt) withOpen = true;
    const piece = { possession, stated, joined };
    if (withAt && kind === "want") {
      // Only what stands after "mit"/"with", up to a negation, a need or "if".
      const tail = text.replace(/^.*?(?:^|\s)(?:mit|with)\s/iu, "");
      out.push({ text: nameIn(tail, true), out: false, ...piece });
    } else if (kind === "want") {
      out.push({ text, out: !withOpen, ...piece });
    } else if (kind === "without") {
      // "Nudeln ohne Ei": the noodles are there, the egg is not, and what follows stays under it.
      out.push({ text: tokensOf(text).slice(0, at).join(" "), out: carry, ...piece });
      carry = true;
    } else if (kind === "plain") {
      if (possession) carry = false;
      out.push({ text, out: carry, ...piece });
    } else {
      withOpen = false;
      out.push({ text, out: true, ...piece });
      if (kind !== "after") carry = named || (possession && !k.much);
    }
  }
}

/** The pieces of a sentence in order, each marked as out or not. */
function piecesOf(sentence: string): Piece[] {
  const all: Piece[] = [];
  for (const clause of sentence.split(RESET)) clausePieces(clause, all);
  return all;
}

/** Longest list of items read from one text; more is not what somebody says to a phone. */
export const MAX_ITEMS = 60;
/** The text is cut before it is read; a dictated list is far shorter. */
export const MAX_TEXT = 4000;

/**
 * The readings of a free text, one per piece, in order and not de-duplicated: the same pieces, negation, need and gone rules
 * as `haveItems`, so a name typed twice is read twice. Used to count how often a name stands in the text (#609).
 */
export function haveReadings(text: string): string[] {
  const out: string[] = [];
  const prepared = text
    .slice(0, MAX_TEXT)
    .replace(LATIN, " ")
    .replace(ABBREVIATION, "$1 ")
    .replace(NO_ITEM, " ")
    .replace(PLACE, "$1 ")
    .replace(MUST_GO, " ")
    .replace(RAN_OUT, " nonemore ")
    .replace(GET_MORE, " buy ");
  for (const sentence of prepared.split(/[.!?\n]+(?=\s|$)|\n+/u)) {
    for (const piece of piecesOf(sentence)) {
      if (piece.out) continue;
      const name = nameIn(piece.text);
      if (name.length >= 2) out.push(name);
    }
  }
  return out;
}

/**
 * The items named in a free text, in order, each once and written as typed ("Tomaten", "Spaghetti", "Sahne").
 * Items that are negated, needed, gone or wanted and sentence words are left out; a piece of one letter is no item.
 */
export function haveItems(text: string): string[] {
  return uniqueReadings(haveReadings(text));
}

/** The readings of `haveReadings` each once, in order, as typed (the first one), at most MAX_ITEMS. */
export function uniqueReadings(readings: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of readings) {
    const key = fold(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.slice(0, MAX_ITEMS);
}

/**
 * Is the text one run of words without any separator ("tomaten zwiebeln eier")? Only then its words may be taken one by
 * one; a name of several words that stands between separators ("cream cheese, olive oil") is never split.
 */
export function isLoose(text: string, items: readonly string[]): boolean {
  return items.length === 1 && !/[,;&+/\n]|\s(?:und|and|oder|or|sowie|plus|dann|then)\s/iu.test(text);
}

/** Damerau-Levenshtein distance is exactly one: one letter more, less, different, or two neighbours swapped. */
function oneApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  if (a.length === b.length) {
    return ra.slice(1) === rb.slice(1) || (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
  }
  return a.length > b.length ? ra.slice(1) === rb : ra === rb.slice(1);
}

/** The shortest word that is corrected: a mistake in a short word is too often another word ("Lauch", "Lachs"). */
const MIN_TYPO_LENGTH = 6;

/** The words of the user's recipes, prepared once: the candidates of a typo grouped by their first letter. */
export interface Vocabulary {
  has: (w: string) => boolean;
  byLetter: Map<string, string[]>;
}

export function makeVocabulary(known: ReadonlySet<string>): Vocabulary {
  const byLetter = new Map<string, string[]>();
  for (const k of known) if (k.length >= MIN_TYPO_LENGTH) byLetter.set(k[0], [...(byLetter.get(k[0]) ?? []), k]);
  return { has: (w) => known.has(w), byLetter };
}

/**
 * Typos in what was typed, corrected only to a word of the user's own recipes (words as `ingredientKey` writes them): a
 * word of six letters or more that is no known word, one letter away from exactly one known word that starts with the
 * same letter. `keep`: words that must stay as they are (kind changers and products).
 */
export function correctTypos(have: string[][], vocab: Vocabulary, keep: ReadonlySet<string>): string[][] {
  const fix = (w: string): string => {
    if (w.length < MIN_TYPO_LENGTH || vocab.has(w) || keep.has(w)) return w;
    const near = (vocab.byLetter.get(w[0]) ?? []).filter((k) => oneApart(k, w));
    return near.length === 1 ? near[0] : w;
  };
  return have.map((words) => words.map(fix));
}
