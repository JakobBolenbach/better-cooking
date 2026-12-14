// "What can I cook?" (#600): the text is the one source of the chips. Pure functions for the places where the text and
// the chips meet: taking a chip away (the name is marked as not at home and its entry leaves the text), carrying the
// AI's reading over a change of the text, and working out which chips that were taken away stay away (#609: by counting
// the mentions of the name in the text). Tested in
// tests/cookReading.test.ts.
import { compareReadings, readingKey } from "./haveCompare";

/** The separators of a list the plugin reads: comma, semicolon and a new line. */
const SEPARATOR = /([,;\n])/;
/** A list marker in front of an entry: "- ", "* ", "• ", "1. ", "2) ". */
const MARKER = /^\s*(?:[-*•]|\d+[.)])\s+/u;

/** The identity of one entry of the text: without list marker, blanks and a closing sentence mark. */
const entryKey = (entry: string) =>
  readingKey(
    entry
      .replace(MARKER, "")
      .trim()
      .replace(/[.!?]+$/u, ""),
  );

const isEntry = (key: string) => (p: string, i: number) => i % 2 === 0 && key !== "" && entryKey(p) === key;

/** The text from the parts without the entry at `at`, keeping the line structure and leaving no empty line behind. */
function withoutEntry(parts: string[], at: number): string {
  const before = parts[at - 1];
  const after = parts[at + 1];
  const blanks = (s: string) => s.replace(/^[ \t]+/u, "");
  if (at === 0) return blanks(parts.slice(2).join("")).replace(/^(?:[ \t]*\n)+/u, "");
  // The first entry of its line with more entries after it on that line: the separator after it goes.
  if (before === "\n" && (after === "," || after === ";"))
    return parts.slice(0, at).join("") + blanks(parts.slice(at + 2).join(""));
  const left = parts.slice(0, at - 1).join("");
  const right = parts.slice(at + 1).join("");
  return left + (left.endsWith("\n") ? right.replace(/^[ \t]*\n/u, "") : right);
}

/**
 * The text without the entries that read as `name` (compared by `readingKey` as the whole entry between separators, so
 * "Tomate" finds "Tomaten"; a list marker and a closing sentence mark do not count). Each is taken out together with one
 * separator, the line structure stays: "Paprika, Tomaten" minus "Tomaten" is "Paprika". Null when no entry reads so (a
 * word in a sentence, a translation).
 */
export function takeOutOfText(text: string, name: string): string | null {
  const key = readingKey(name);
  let out = text;
  let took = false;
  for (;;) {
    const parts = out.split(SEPARATOR);
    const at = parts.findIndex(isEntry(key));
    if (at < 0) break;
    out = withoutEntry(parts, at);
    took = true;
  }
  return took ? out : null;
}

/** The words of a text: runs of letters and digits. */
const WORDS = /[\p{L}\p{N}]+/gu;

/**
 * How often the text mentions `name`, at word level and anywhere, also inside a sentence: a run of words as long as the
 * name, compared by `readingKey`, so "Pilze" and "Pilzen" mention "Pilz" and "saure Sahne" is two words; "Buttermilch"
 * does not mention "Butter" and "Pil" does not mention "Pilz".
 */
export function mentions(text: string, name: string): number {
  const key = readingKey(name);
  const n = name.match(WORDS)?.length ?? 0;
  const words = text.match(WORDS) ?? [];
  if (n === 0 || key === "") return 0;
  let count = 0;
  for (let i = 0; i + n <= words.length; i++) if (readingKey(words.slice(i, i + n).join(" ")) === key) count++;
  return count;
}

/** A name taken away with its cross: as the user saw it, and how often the text mentioned it right after the cross. */
export interface RemovedName {
  name: string;
  base: number;
}
/** The names taken away, by `readingKey`. */
export type RemovedMap = ReadonlyMap<string, RemovedName>;

/**
 * A chip taken away with its cross: the name is always marked as not at home (it also goes to the AI so), and its entries
 * leave the text where there are any. The mentions left in the text then are the baseline: the name stays away until the
 * text mentions it more often (a word inside a sentence cannot be taken out, so typing it once more brings it back).
 */
export function takeAway(text: string, removed: RemovedMap, name: string): { text: string; removed: RemovedMap } {
  const out = takeOutOfText(text, name) ?? text;
  return { text: out, removed: new Map(removed).set(readingKey(name), { name, base: mentions(out, name) }) };
}

/** The baselines for a changed text: lowered to the count where the text mentions the name less than before, never raised. */
export function lowerBases(removed: RemovedMap, text: string): RemovedMap {
  let next: Map<string, RemovedName> | null = null;
  for (const [key, r] of removed) {
    const now = mentions(text, r.name);
    if (now < r.base) (next ??= new Map(removed)).set(key, { ...r, base: now });
  }
  return next ?? removed;
}

/**
 * The AI's reading carried over to the text as it is now: entries that are new in the plugin's reading `now` against the
 * reading `before` of the text the AI was asked about come on top, entries of `before` that are gone leave the AI's list
 * (by `readingKey`). The same reading gives the AI's list as it is.
 */
export function carryReading(ai: readonly string[], before: readonly string[], now: readonly string[]): string[] {
  const { added, dropped } = compareReadings(before, now);
  const gone = new Set(dropped.map(readingKey));
  const out = ai.filter((i) => !gone.has(readingKey(i)));
  const have = new Set(out.map(readingKey));
  for (const i of added) if (!have.has(readingKey(i))) out.push(i);
  return out;
}

/**
 * The names that stay away now: those the text mentions no more often than right after the cross. It is worked out from
 * the text each time, so a half typed name ("Buttermilch" while "Butter" was taken away) stays away and a name typed again
 * anywhere comes back.
 */
export function activeRemoved(removed: RemovedMap, text: string): ReadonlyMap<string, string> {
  const kept = new Map<string, string>();
  for (const [key, r] of removed) if (mentions(text, r.name) <= r.base) kept.set(key, r.name);
  return kept;
}
