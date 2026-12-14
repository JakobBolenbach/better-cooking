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
  TRAILING,
  ALSO,
  AMOUNT,
  UNIT_WORDS,
  NOUN_UNITS,
  PREPOSITION_WORDS,
  NUMBER,
  DETERMINERS,
  GONE_LEAD,
  RESET,
  JOIN,
  ADDS,
  ADDS_LEAD,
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

/** A piece of a clause with what is read from it once: the text, its kind (`kindOf`), whether it has a name and whether an "und" joined it. */
export interface Slot {
  text: string;
  k: ReturnType<typeof kindOf>;
  named: boolean;
  joined: boolean;
}

/** The pieces of a clause as slots; "Eier, Milch, und Butter" (comma before "und"): the "und" word is no part of the name. */
export function slotsOf(clause: string): Slot[] {
  const parts = cutFurther(clause).split(JOIN);
  const slots: Slot[] = [];
  for (let n = 0; n < parts.length; n += 2) {
    const lead = ADDS_LEAD.exec(parts[n]);
    const text = lead ? parts[n].slice(lead[0].length) : parts[n];
    const joined = lead !== null || (n > 0 && ADDS.has(parts[n - 1].trim().toLowerCase()));
    slots.push({ text, k: kindOf(text), named: nameIn(text) !== "", joined });
  }
  return slots;
}

/** A statement that something is there: "übrig", "liegen", "left", "there"; a bare "noch"/"still" is none ("und noch Milch"). */
const hasStating = (text: string) =>
  tokensOf(text).some((t) => STATING.has(wordOf(t)) && !["noch", "still"].includes(wordOf(t)));

/** The piece has a verb of its own ("sind Eier", "Milch ist"): a bare list of names has none. */
const hasVerb = (text: string) =>
  tokensOf(text).some((t) => BEING_PLURAL.has(wordOf(t)) || BEING_SINGULAR.has(wordOf(t)));

/**
 * The clauses of a sentence, cut at "aber"/"but"/"nur"/"only" and the like (`RESET`). Not a cut: "nur"/"only" directly after
 * a need or missing word or an open "ist"/"sind"/"is"/"are" ("Ich brauche nur Eier", "Was fehlt, ist nur Milch"), and
 * "aber"/"but" after an open "ist"/"sind"/"is"/"are" ("Was fehlt, sind aber Eier").
 */
export function clausesOf(sentence: string): string[] {
  const parts = sentence.split(new RegExp(`(${RESET.source})`, "iu"));
  const clauses = [parts[0]];
  for (let i = 1; i < parts.length; i += 2) {
    const last = wordOf(tokensOf(clauses[clauses.length - 1]).pop() ?? "");
    const cut = wordOf(parts[i]);
    const being = BEING_SINGULAR.has(last) || BEING_PLURAL.has(last);
    const joins =
      (["nur", "only"].includes(cut) && (being || NEED.has(last) || MISSING.has(last))) ||
      (["aber", "but"].includes(cut) && being);
    if (joins) clauses[clauses.length - 1] += " " + parts[i + 1];
    else clauses.push(parts[i + 1]);
  }
  return clauses;
}

/**
 * Is the slot only a name with "auch"/"ebenfalls"/"too"/"also"/"as well" in front or at its end ("die Milch auch",
 * "auch die Milch", "die Milch auch schon")? Then it follows the statement before it. Known limit: "aber auch" is a cut
 * and starts a clause of its own, so "Eier sind alle, aber Milch auch" is not read here.
 */
export function isAlsoPiece(s: Slot): boolean {
  if (s.k.kind !== "plain" || s.k.possession || s.k.stated || !s.named) return false;
  const words = tokensOf(s.text).map(wordOf).filter(Boolean);
  while (words.length > 1 && (TRAILING.has(words[words.length - 1]) || CLOSERS.has(words[words.length - 1]))) {
    if (ALSO.has(words[words.length - 1])) break;
    words.pop();
  }
  const last = words[words.length - 1] ?? "";
  const alsoEnd = ALSO.has(last) && (last !== "well" || words[words.length - 2] === "as");
  return alsoEnd || (ALSO.has(words[0]) && words[0] !== "well");
}

/**
 * A missing, needed or gone piece without a name and without a negation word ("Was fehlt", "Was ich brauche", "Was alle
 * ist", "what's missing", "ich muss einkaufen") opens a carry (`runOut`). "Nonemore" (from "ran out of") is no negation word
 * here: "What we ran out of, milk" opens it.
 */
export function opensCarry(s: Slot): boolean {
  const { k } = s;
  if (k.possession || k.summary || !["not", "missing", "after"].includes(k.kind) || s.named) return false;
  return !tokensOf(s.text).some((t) => NEGATORS.has(wordOf(t)) && wordOf(t) !== "nonemore");
}

/** A relative opener ("Was alle ist", "What's gone") says nothing about the piece before it, so it takes nothing back. */
export const isRelative = (text: string) => ["was", "what", "whats"].includes(wordOf(tokensOf(text)[0] ?? ""));

/** A piece that ends in "ist"/"sind"/"is"/"are" has a verb left open ("Reis ist aber noch da"). */
const dangling = (text: string) => {
  const last = wordOf(tokensOf(text).pop() ?? "");
  return BEING_SINGULAR.has(last) || BEING_PLURAL.has(last);
};

/**
 * The run after an opener at slot `i` of a clause: the pure name pieces, comma pieces and "und" additions alike, up to a
 * piece that is no plain name. If the run ends in a piece with a verb of having or a statement word ("noch", "still",
 * "left") it says that this is there: that piece and the "und" list it belongs to are there, the pieces before that
 * list are out, being on the safe side. Without such an end the whole run is out ("Was fehlt, Eier, Milch, Butter").
 * A piece without a name that has a verb of having or such a word ends the run without being in it. `resetAfter`: a "aber"
 * follows the clause, so a last piece that ends in "ist"/"sind" is not in the run ("Reis ist aber noch da").
 * Returns the flags of the slots that are out.
 */
export function runOut(slots: Slot[], i: number, resetAfter: boolean): boolean[] {
  const flags = slots.map(() => false);
  const run: number[] = [];
  let ends = false;
  for (let m = i + 1; m < slots.length; m++) {
    const s = slots[m];
    const says = s.k.possession || hasStating(s.text);
    if (s.k.kind !== "plain") break;
    if (!s.named) {
      if (says) break;
      continue;
    }
    if (resetAfter && m === slots.length - 1 && dangling(s.text)) break;
    run.push(m);
    if (says) {
      ends = true;
      break;
    }
  }
  // The pieces before the end piece are its subject too, unless one has a verb of its own ("sind Eier"): that one separates.
  let from = ends ? 0 : run.length;
  for (let r = run.length - 2; ends && r >= 0 && from === 0; r--) if (hasVerb(slots[run[r]].text)) from = r + 1;
  for (const m of run.slice(0, from)) flags[m] = true;
  return flags;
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
