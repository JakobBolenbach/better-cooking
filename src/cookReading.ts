// "What can I cook?" (#600): the text is the one source of the chips. Pure functions for the places where the text and
// the chips meet: taking a chip away (the name is marked as not at home and its entry leaves the text), carrying the
// AI's reading over a change of the text, and working out which chips that were taken away stay away (#609: by counting
// how often the plugin's reading names it). Tested in
// tests/cookReading.test.ts.
import { compareReadings, readingKey } from "./haveCompare";
import { haveReadings } from "./haveText";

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

/** How often the plugin's reading of the text names each ingredient (by `readingKey`), not de-duplicated (#609). */
export function countReadings(readings: readonly string[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const name of readings) counts.set(readingKey(name), (counts.get(readingKey(name)) ?? 0) + 1);
  return counts;
}

/** `countReadings` of the plugin's reading of the text. */
export const readingCounts = (text: string): ReadonlyMap<string, number> => countReadings(haveReadings(text));

/** A name taken away with its cross: as the user saw it, how often the text read it right after the cross, and the entry the cross took out of the text. */
export interface RemovedName {
  name: string;
  base: number;
  entry?: string;
}
/** The names taken away, by `readingKey`. */
export type RemovedMap = ReadonlyMap<string, RemovedName>;

/** The first entry of the text that reads as `name`, as typed without list marker and closing sentence mark. */
function entryOf(text: string, name: string): string | undefined {
  const key = readingKey(name);
  const at = text.split(SEPARATOR).find(isEntry(key));
  return at
    ?.replace(MARKER, "")
    .trim()
    .replace(/[.!?]+$/u, "");
}

/**
 * A chip taken away with its cross: the name is always marked as not at home (it also goes to the AI so), and its entries
 * leave the text where there are any (the entry is kept to put it back). The count of the name in the text right after the
 * cross is the baseline and never changes: the name stays away while the text reads it no more often, and comes back while
 * it reads it more often (a word inside a sentence cannot be taken out, so it must be typed once more).
 */
export function takeAway(text: string, removed: RemovedMap, name: string): { text: string; removed: RemovedMap } {
  const out = takeOutOfText(text, name) ?? text;
  const entry = out === text ? undefined : entryOf(text, name);
  const base = readingCounts(out).get(readingKey(name)) ?? 0;
  return { text: out, removed: new Map(removed).set(readingKey(name), { name, base, entry }) };
}

/**
 * The text with an entry put back on a line of its own (a new line ends a sentence, so no "aber keine" or "brauche" before
 * it reaches the entry): in the marker style of the last line of a marked list, the next number for a numbered one.
 */
export function withEntry(text: string, entry: string): string {
  const rest = text.replace(/\s+$/u, "");
  if (!rest) return entry;
  const last = rest.slice(rest.lastIndexOf("\n") + 1);
  const numbered = /^(\s*)(\d+)([.)])\s+/u.exec(last);
  if (numbered) return `${rest}\n${numbered[1]}${Number(numbered[2]) + 1}${numbered[3]} ${entry}`;
  const bullet = /^(\s*[-*•])\s+/u.exec(last);
  return `${rest}\n${bullet ? `${bullet[1]} ` : ""}${entry}`;
}

/** The text with the entry of a name put back when the plugin's reading then names it; null when it would not (the text cap, anything else). */
export function putBack(text: string, name: string, entry: string): string | null {
  const next = withEntry(text, entry);
  return (readingCounts(next).get(readingKey(name)) ?? 0) > 0 ? next : null;
}

/**
 * A change of the field that starts over: pasted, dropped or replaced input (dictation, autocorrect), or a change that
 * puts new text in place of more than half of the old text. Typing key by key never is.
 */
export function isFreshText(before: string, after: string, inputType = ""): boolean {
  if (["insertFromPaste", "insertFromDrop", "insertReplacementText"].includes(inputType)) return true;
  let head = 0;
  const max = Math.min(before.length, after.length);
  while (head < max && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const kept = head + tail;
  return after.length > kept && (before.length - kept) * 2 > before.length;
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

const NONE: ReadonlyMap<string, string> = new Map();

/**
 * The names that stay away now: those the plugin's reading of the text (`counts`) names no more often than right after the
 * cross. It is worked out from the text each time, so a half-typed name ("Buttermilch" while "Butter" was taken away) or a
 * word that makes a longer name ("peanut butter") stays away, and a name typed again as an item comes back.
 */
export function activeRemoved(removed: RemovedMap, counts: ReadonlyMap<string, number>): ReadonlyMap<string, string> {
  const kept = new Map<string, string>();
  for (const [key, r] of removed) if ((counts.get(key) ?? 0) <= r.base) kept.set(key, r.name);
  return kept.size === 0 ? NONE : kept;
}
