// "What can I cook?" (#600): the text is the one source of the chips. Pure functions for the places where the text and
// the chips meet: taking a chip away (the name is marked as not at home and its entry leaves the text), carrying the
// AI's reading over a change of the text, and working out which chips that were taken away stay away. Tested in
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

/** How many entries of the text read as `name` (the whole entry, as in `takeOutOfText`). */
export function countEntries(text: string, name: string): number {
  return text.split(SEPARATOR).filter(isEntry(readingKey(name))).length;
}

/**
 * A chip taken away with its cross: the name is always marked as not at home (it also goes to the AI so), and its entries
 * leave the text where there are any. After that no entry reads as the name, so typing it again as an entry releases it.
 */
export function takeAway(
  text: string,
  removed: ReadonlyMap<string, string>,
  name: string,
): { text: string; removed: ReadonlyMap<string, string> } {
  return { text: takeOutOfText(text, name) ?? text, removed: new Map(removed).set(readingKey(name), name) };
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
 * The chips that stay away now: the names taken away whose key no entry of the text reads as. It is worked out from the
 * text each time and nothing is released for good, so a name that is only half typed ("Buttermilch" while "Butter" was
 * taken away) or typed and deleted again stays away, and the name comes back only while an entry of its own reads as it.
 */
export function activeRemoved(removed: ReadonlyMap<string, string>, text: string): ReadonlyMap<string, string> {
  if (removed.size === 0) return removed;
  const kept = new Map([...removed].filter(([, name]) => countEntries(text, name) === 0));
  return kept.size === removed.size ? removed : kept;
}
