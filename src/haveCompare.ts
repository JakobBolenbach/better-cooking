// "What can I cook?" (#264): what the own AI read differently from the plugin's own reading of the same text. Both lists
// are compared by ingredient identity (src/ingredientKey.ts), so "Tomaten" and "Tomate" are one ingredient and only a
// real difference is reported. Pure functions, tested in tests/haveCompare.test.ts.
import { ingredientKey } from "./ingredientKey";
import { tr } from "./i18n";

/** How many names a result line spells out before it stops with "…". */
const LISTED = 8;

/** The identity of one name: as the shopping list writes it, the lower-cased name when that leaves nothing. */
export const readingKey = (name: string): string => ingredientKey(name).trim() || name.trim().toLowerCase();

/** What the AI added (its names, in its order) and what it left out of the plugin's reading (the plugin's names). */
export interface ReadingDiff {
  added: string[];
  dropped: string[];
}

export function compareReadings(local: readonly string[], ai: readonly string[]): ReadingDiff {
  const localKeys = new Set(local.map(readingKey));
  const aiKeys = new Set(ai.map(readingKey));
  return {
    added: ai.filter((i) => !localKeys.has(readingKey(i))),
    dropped: local.filter((i) => !aiKeys.has(readingKey(i))),
  };
}

/** The plugin's reading looks weak when it found nothing, or at most one item in a longer text: then the AI is worth a click. */
export function isWeakReading(text: string, items: readonly string[]): boolean {
  if (items.length === 0) return true;
  const words = text.split(/\s+/).filter(Boolean).length;
  return words >= 6 && items.length <= 1;
}

const names = (list: string[]) => list.slice(0, LISTED).join(", ") + (list.length > LISTED ? " …" : "");

/** The visible line under the button, in the UI language. */
export function readingLine(diff: ReadingDiff): string {
  const { added, dropped } = diff;
  if (added.length === 0 && dropped.length === 0) return tr("cookAiSame");
  const more = added.length
    ? tr(added.length === 1 ? "cookAiAddedOne" : "cookAiAdded", { n: added.length, list: names(added) })
    : "";
  const less = dropped.length ? tr(added.length ? "cookAiDropped" : "cookAiDroppedOnly", { list: names(dropped) }) : "";
  return [more, less].filter(Boolean).join(" ");
}
