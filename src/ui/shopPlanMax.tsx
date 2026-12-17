// The maximum of stores on the page "Shopping plan" (#675): the setting as a small stepper beside the kinds of plan, and the sentence above the plan when more stores are chosen by hand than the
// maximum allows, with its way out. The stepper writes the same setting as the settings page (`shopMaxStores`), so the plan is worked out again at once. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { maxNotice, pinnedCount, pinTarget } from "../shopMaxNotice";
import { MAX_STORES } from "../shopPrices";
import type { PlanView } from "../shopPlanView";
import type { PlanMode } from "./shopPlanUi";
import type { PriceSheetRef } from "./shoppingUi";
import { Stepper } from "./stepper";

const stores = (n: number): string => tr(n === 1 ? "shopMaxOne" : "shopMaxMany", { n });

/** "At most 3 stores" with arrows; at 1 and at the highest value the setting allows the arrow is dimmed. */
export function MaxStepper({ max, onSet }: { max: number; onSet: (n: number) => void }) {
  return (
    <div class="rz-sp-max-wahl">
      <span class="rz-leise">{tr("shopMaxLabel")}</span>
      <Stepper
        value={stores(max)}
        prevLabel={tr("shopMaxLess")}
        nextLabel={tr("shopMaxMore")}
        onPrev={() => onSet(max - 1)}
        onNext={() => onSet(max + 1)}
        prevOff={max <= 1}
        nextOff={max >= MAX_STORES}
        live
      />
    </div>
  );
}

/** Above the plan when more stores are chosen by hand than the maximum: raise the maximum when that is enough, else go to an item chosen by hand to take its choice back. Nothing otherwise. */
export function MaxNotice(p: {
  view: PlanView;
  mode: PlanMode;
  onSet?: (n: number) => void;
  onSheet?: (ref: PriceSheetRef) => void;
}) {
  const note = maxNotice(pinnedCount(p.view.pins), p.view.search.maxStores, p.mode);
  if (!note) return null;
  const target = pinTarget(p.view);
  const { onSet, onSheet } = p;
  return (
    <div class="rz-hinweis rz-hinweis-warn rz-sp-max" role="status">
      <p>{tr("shopMaxOver", { pinned: note.pinned, max: note.max })}</p>
      {note.raiseTo !== null && onSet && (
        <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => onSet(note.raiseTo as number)}>
          {tr("shopMaxRaise", { n: note.raiseTo })}
        </button>
      )}
      {note.raiseTo === null && (
        <>
          <p>{tr("shopMaxTakeBack", { top: MAX_STORES })}</p>
          {target && onSheet && (
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => onSheet(target)}>
              {tr("shopMaxTakeBackGo")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
