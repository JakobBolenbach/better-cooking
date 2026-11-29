// The preview of the dialog for a fresh reading (issue #176) without Obsidian: the same data the plugin gives, worked
// out with the real functions. ?unbekannt=1 on the preview page strips the fingerprints, so no hand edits can be known.
import { compareMerged } from "../src/changeView";
import { fingerprintKnown } from "../src/improve";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { parseRecipe, todayIso } from "../src/parse";
import { planRefetch, type Preview, type RefetchOptions } from "../src/refetch";
import type { SchemaRecipe } from "../src/schemaorg";

export function reviewPreview(
  text: string,
  fresh: SchemaRecipe,
  via: "page" | "ai" | "proposal",
  options: Partial<RefetchOptions> = {},
  extra: Partial<Extract<Preview, { ok: true }>> = {},
): Preview {
  const unknown = !fingerprintKnown(parseRecipe("", text));
  const plan = planRefetch(text, fresh, {
    format: DEFAULT_FORMAT,
    today: todayIso(),
    replace: [],
    unknownEdits: via === "proposal" ? unknown : undefined,
    ...options,
  });
  const compare = compareMerged(parseRecipe("", text), plan.full, plan.changes, DEFAULT_FORMAT.fields);
  return { ok: true, changes: plan.changes, via, edited: plan.edited, unknown, compare, ...extra };
}
