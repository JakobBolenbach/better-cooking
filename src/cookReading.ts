// "What can I cook?" (#600): the text is the one source of the chips. Pure functions for the three places where the
// text and the chips meet: taking a chip's name out of the text, carrying the AI's reading over a change of the text,
// and letting a chip that was taken away come back when its name is typed again. Tested in tests/cookReading.test.ts.
import { compareReadings, readingKey } from "./haveCompare";
import { haveItems } from "./haveText";

/** The separators of a list the plugin reads: comma, semicolon and a new line. */
const SEPARATOR = /([,;\n])/;

/** The text of one entry as the plugin reads it: without blanks and a closing sentence mark. */
const entryText = (entry: string) =>
  entry
    .trim()
    .replace(/[.!?]+$/u, "")
    .toLowerCase();

/** The parts of a list (entry, separator, entry, ...) without the entry at `at` and the separator that joins it to the one before (the one after for the first). */
function withoutEntry(parts: string[], at: number): string[] {
  if (at > 0) return [...parts.slice(0, at - 1), ...parts.slice(at + 1)];
  const rest = parts.slice(2);
  if (rest.length) rest[0] = rest[0].replace(/^[ \t]+/u, "");
  return rest;
}

/**
 * The text without `name`, when the name stands in it as an entry of its own (case ignored, the whole entry between
 * separators, taken out together with one separator): "Paprika, Tomaten" minus "Tomaten" is "Paprika". The rest of the
 * text stays as it is. Null when the name is no entry of its own (a word in a sentence, a translation).
 */
export function takeOutOfText(text: string, name: string): string | null {
  const want = name.trim().toLowerCase();
  if (!want) return null;
  let out = text;
  let took = false;
  for (;;) {
    const parts = out.split(SEPARATOR);
    const at = parts.findIndex((p, i) => i % 2 === 0 && entryText(p) === want);
    if (at < 0) break;
    out = withoutEntry(parts, at).join("");
    took = true;
  }
  return took ? out : null;
}

/**
 * The AI's reading of the text it was asked about (`asked`), carried over to the text as it is now: entries that are
 * new in the plugin's reading of `now` come on top, entries of the reading of `asked` that are gone leave the AI's list
 * (by `readingKey`). The same text gives the AI's list as it is.
 */
export function carryReading(ai: readonly string[], asked: string, now: string): string[] {
  if (asked === now) return [...ai];
  const { added, dropped } = compareReadings(haveItems(asked), haveItems(now));
  const gone = new Set(dropped.map(readingKey));
  const out = ai.filter((i) => !gone.has(readingKey(i)));
  const have = new Set(out.map(readingKey));
  for (const i of added) if (!have.has(readingKey(i))) out.push(i);
  return out;
}

/**
 * The chips taken away (key to name) after the text changed from `before` to `after`: a name leaves the set as soon as it
 * is in the plugin's reading of the new text and was not in the one before, so typing it again gives the chip again.
 */
export function releaseRemoved(
  removed: ReadonlyMap<string, string>,
  before: string,
  after: string,
): ReadonlyMap<string, string> {
  if (removed.size === 0) return removed;
  const was = new Set(haveItems(before).map(readingKey));
  const now = new Set(haveItems(after).map(readingKey));
  const next = new Map(removed);
  for (const key of removed.keys()) if (now.has(key) && !was.has(key)) next.delete(key);
  return next.size === removed.size ? removed : next;
}
