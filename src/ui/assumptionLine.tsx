// The quiet line about assumed steps on the recipe page (ADR 0011): "n of m steps are assumptions" with the button
// "Assumptions are right", or, once confirmed, "Assumptions confirmed". The markers stay in the steps.
import type { RecipeView } from "../types";
import { tr } from "../i18n";

export function AssumptionLine(p: {
  a: NonNullable<RecipeView["assumptions"]>;
  /** An improvement is running for the note: the button waits. */
  busy: boolean;
  onConfirm?: () => void;
}) {
  const { a } = p;
  if (a.confirmed) return <p class="rz-leise rz-annahmen">{tr("assumptionsConfirmed")}</p>;
  return (
    <p class="rz-leise rz-annahmen">
      {tr("assumptionsLine", { n: a.assumed, m: a.total })} {a.others ? `${tr("assumptionsOthers")} ` : ""}
      {p.onConfirm && (
        <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.busy} onClick={p.onConfirm}>
          {tr("assumptionsConfirm")}
        </button>
      )}
    </p>
  );
}
