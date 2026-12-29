// Where the steps the import added (ADR 0011) show: the recipe page and the card in the overview ask the same
// functions, so the two never disagree. Added steps alone are no warning. Pure, tested in tests/assumptionView.test.ts.
import { shownError } from "./improveOffer";
import type { RecipeView } from "./types";

export type AssumptionView = Pick<
  RecipeView,
  | "importState"
  | "importError"
  | "improving"
  | "improvement"
  | "improveCard"
  | "improveFailed"
  | "findings"
  | "assumptions"
>;

/** The import is partial, the added steps wait for a look and nothing else keeps it partial. */
export const onlyAssumedSteps = (r: AssumptionView): boolean =>
  r.importState === "teilweise" &&
  !!r.assumptions &&
  !r.assumptions.confirmed &&
  !r.assumptions.others &&
  !shownError(r);

export interface AssumptionPlace {
  /** The warning box of the import state. */
  warn: boolean;
  /**
   * The sentence about the added steps: in a calm box of its own, as a quiet line, inside the warning box, only the
   * note that they are confirmed, or nothing.
   */
  part: "calm" | "quiet" | "warn" | "confirmed" | "none";
}

export function assumptionPlace(r: AssumptionView): AssumptionPlace {
  const pending = !!r.assumptions && !r.assumptions.confirmed;
  // One hint box per page (design guide): beside any other one the sentence is a quiet line.
  const otherBox = !!(r.improving || r.improvement || r.improveCard || r.improveFailed || r.findings);
  if (onlyAssumedSteps(r)) return { warn: false, part: otherBox ? "quiet" : "calm" };
  const warn = !r.improving && !r.improveCard && !!r.importState && r.importState !== "fertig";
  const open = warn ? "warn" : "quiet";
  return { warn, part: pending ? open : r.assumptions ? "confirmed" : "none" };
}
