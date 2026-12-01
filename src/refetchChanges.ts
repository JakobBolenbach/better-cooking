// What a merge changes, as short parts for the confirmation dialog (split off src/refetch.ts): the parts that differ
// between two notes, and what a proposal changes besides the recipe parts. Pure, tested through tests/refetch.test.ts.
import { PARTS, partValues, type Part } from "./fingerprint";
import { parseRecipe } from "./parse";
import type { NoteFormat } from "./noteFormat";
import type { Change, ImproveOptions } from "./refetch";
import type { Recipe } from "./types";

const count = (r: Recipe) => r.ingredients.reduce((n, g) => n + g.ingredients.length, 0);
const LISTS: Partial<Record<Part, (r: Recipe) => number>> = {
  ingredients: count,
  steps: (r) => r.steps.length,
  tips: (r) => r.tips.length,
};

/**
 * What differs between two notes, as short parts for the confirmation dialog: the same normalised values that the
 * fingerprint hashes (so a changed bullet or placeholder is no change), counts for lists as before.
 */
export function changesBetween(oldText: string, newText: string, fields: NoteFormat["fields"], old?: Recipe): Change[] {
  const ra = old ?? parseRecipe("", oldText, 0, fields);
  const rb = parseRecipe("", newText, 0, fields);
  const a = partValues(oldText, fields, ra);
  const b = partValues(newText, fields, rb);
  const out: Change[] = PARTS.filter((p) => a[p] !== b[p]).map((part) => {
    const n = LISTS[part];
    return n ? { part, from: n(ra), to: n(rb) } : { part };
  });
  if ((ra.image ?? "") !== (rb.image ?? "")) out.push({ part: "image" });
  return out;
}

/** What a proposal changes besides the recipe parts: the import state or its reason, a timeline the note lacks. */
export const improveChanges = (old: Recipe, imp: ImproveOptions): Change[] => [
  ...(old.importState !== imp.state || (old.importError ?? "") !== (imp.error ?? "")
    ? [{ part: "state" as const }]
    : []),
  ...(imp.timeline && !old.timeline ? [{ part: "timeline" as const }] : []),
];

