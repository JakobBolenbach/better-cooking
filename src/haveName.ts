// Reading one piece of the free text of "What can I cook?" (#249), pure: what the piece says (a negation, a need, a
// wish, "gone") and the ingredient name in it, plus `markPlace` and `cutFurther`, the cuts at a further-statement word or
// a place phrase. Used by src/haveText.ts, which cuts the text into pieces and decides over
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
  ALSO,
  AMOUNT,
  UNIT_WORDS,
  NOUN_UNITS,
  PREPOSITION_WORDS,
  NUMBER,
  DETERMINERS,
  GONE_LEAD,
  JOIN,
  FURTHER_CUT,
  PLACE_MARK,
  PLACE,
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

/** Is the piece only a name with "auch"/"ebenfalls"/"too"/"also"/"as well" at its end ("die Milch auch")? Then it follows the statement before it. */
export function isAlsoPiece(text: string): boolean {
  const words = tokensOf(text).map(wordOf).filter(Boolean);
  const last = words[words.length - 1] ?? "";
  const alsoEnd = ALSO.has(last) && (last !== "well" || words[words.length - 2] === "as");
  const k = kindOf(text);
  return alsoEnd && k.kind === "plain" && !k.possession && !k.stated && nameIn(text) !== "";
}

/**
 * A missing, needed or gone piece without a name and without a negation word ("Was fehlt", "Was ich brauche", "Was alle
 * ist", "what's missing"): what it says goes on to the next piece, if that is a plain name (`takesCarry`).
 */
export function opensCarry(text: string, k: ReturnType<typeof kindOf>): boolean {
  if (k.possession || k.summary || !["not", "missing", "after"].includes(k.kind)) return false;
  return nameIn(text) === "" && !tokensOf(text).some((t) => NEGATORS.has(wordOf(t)));
}

/**
 * Does a piece take such a carry: a plain name ("Eier", "Milch und Eier") or a "sind"/"is" statement ("sind Eier"), but
 * no verb of having and no "noch"/"still"/"left": those say that something is there ("Eier liegen noch im Kühlschrank").
 */
export function takesCarry(text: string): boolean {
  const k = kindOf(text);
  const stating = tokensOf(text).some((t) => STATING.has(wordOf(t)));
  return k.kind === "plain" && !k.possession && !stating && nameIn(text) !== "";
}

/** A piece that says nothing but "there" and has a name of its own: no negation, need, wish or "gone". */
const plainNamed = (text: string) => kindOf(text).kind === "plain" && nameIn(text) !== "";

/** A closed statement that something is gone ("Die Eier sind alle"): "gone" reaches only backwards, so nothing after it is covered. */
function closedGone(text: string): boolean {
  const k = kindOf(text);
  return (
    k.kind === "after" &&
    nameIn(
      tokensOf(text)
        .slice(k.at + 1)
        .join(" "),
    ) === ""
  );
}

/** Marks the place phrases of a text ("im Kühlschrank") for `cutFurther`; they are no part of a name. */
export const markPlace = (text: string) => text.replace(/\u00a0/g, " ").replace(PLACE, `$1 ${PLACE_MARK} `);

/**
 * Words that start a further statement ("außerdem", "besides", "as well as") and place phrases between words ("Paprika
 * im Kühlschrank Hähnchen") are a cut only when a plain piece with a name (or a closed "gone" statement) stands in front and a plain piece with
 * a name after, up to the next separator: "Paprika außerdem Hähnchen" is two items. Anywhere else they are fillers and fall away, so they never
 * separate a verb or a negation from what it covers ("Ich brauche außerdem Milch", "Eier im Kühlschrank habe ich
 * keine"): a false "you have it" is worse than a miss.
 */
export function cutFurther(clause: string): string {
  return clause
    .split(JOIN)
    .map((part, i) => {
      if (i % 2) return part;
      const segs = part.split(FURTHER_CUT);
      return segs.reduce((out, seg, k) => {
        const cut = k > 0 && (plainNamed(segs[k - 1]) || closedGone(segs[k - 1])) && plainNamed(seg);
        return out + (cut ? ", " : " ") + seg;
      });
    })
    .join("");
}
