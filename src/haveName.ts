// Reading one piece of the free text of "What can I cook?" (#249), pure: what the piece says (a negation, a need, a
// wish, "gone") and the ingredient name in it. Used by src/haveText.ts, which cuts the text into pieces and decides over
// them.
import {
  fold,
  CONJUNCTION,
  NEGATORS,
  NEED,
  MISSING,
  WITHOUT,
  WANT,
  AFTER,
  AFTER_END,
  POSSESSION,
  BEING_PLURAL,
  STATING,
  BEING_SINGULAR,
  MUCH,
  SUMMARY,
  MARKERS,
  SENTENCE,
  CLOSERS,
  AMOUNT,
  UNIT_WORDS,
  NOUN_UNITS,
  PREPOSITION_WORDS,
  NUMBER,
  DETERMINERS,
  GONE_LEAD,
} from "./haveWords";

export const tokensOf = (text: string) => text.split(/\s+/).filter(Boolean);

export type Kind = "plain" | "want" | "not" | "after" | "missing" | "without";

export const wordOf = (t: string) => fold(t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));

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
export function kindOf(text: string): {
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

export const trimmed = (t: string) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * The ingredient name of a piece: its words up to the first preposition or word of use ("Tomaten aus der Dose",
 * "Tortellini mit Spinat", "beef for the burgers"; one in front is dropped), without sentence, amount, packaging and
 * deciding words and closing words ("mir", "too", "komplett"). The end is found on the words as they are, before any is dropped. `stopAtMarker`: it also ends at a
 * negation, a need or a conjunction ("chicken if I have no rice").
 */
export function nameIn(text: string, stopAtMarker = false): string {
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
