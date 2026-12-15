// "<product> will not be suggested again" with a way back: after a tap on "Not this product", on the page "Shopping plan" and on the shopping list by store.
// Part of the UI (Preact).
import { tr } from "../i18n";
import type { PlanChoice } from "./shopPlanParts";

/** "<product> will not be suggested again" with a way back; stays until the next tap. */
export function RejectedBar({ choice, onUndo }: { choice: PlanChoice; onUndo: () => void }) {
  return (
    <div class="rz-plan-rueckgaengig" role="status">
      <span>{tr("shopPlanRejected", { product: choice.product })}</span>
      <button
        type="button"
        class="rz-knopf rz-knopf-klein"
        aria-label={tr("planUndoFor", { title: choice.product })}
        onClick={onUndo}
      >
        {tr("planUndo")}
      </button>
    </div>
  );
}
