// The maximum of stores on the page "Shopping plan" (#675): the setting as a small stepper beside the kinds of plan, and, under the sentence of the recommendation, the way out when more stores
// are chosen by hand than the maximum allows. The stepper writes the same setting as the settings page (`shopMaxStores`), so the plan is worked out again at once. Part of the UI from
// src/ui/shopPlanPage.tsx (Preact).
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { maxNotice, pinnedCount, pinnedStops, sheetOf } from "../shopMaxNotice";
import { MAX_STORES } from "../shopPrices";
import type { PlanView } from "../shopPlanView";
import type { PlanMode, ShopPlanUi } from "./shopPlanUi";
import type { PriceSheetRef } from "./shoppingUi";
import { Stepper } from "./stepper";

/** Changes the maximum: gets the value the setting has now and says the new one. `focus`: the sentence takes the focus once the plan is drawn again (the button that was tapped is gone). */
export type SetMax = (next: (current: number) => number, focus?: boolean) => void;

/**
 * Writing the maximum from the plan page: the setting is written through the host (`onMaxStores`); the app draws the page again with the new settings (like after a write in the settings page),
 * and the plan follows. After "Raise the maximum to N" the button is gone, so the sentence takes the focus once the plan is drawn again and the new maximum is said (`said`).
 */
export function useMaxWrite(
  ui: Pick<ShopPlanUi, "clearStoreCount">,
  write: ((next: (current: number) => number) => Promise<unknown> | void) | undefined,
  max: number,
  root: RefObject<HTMLElement>,
  /** What the page draws from the plan: the spoken note goes when the plan is drawn anew. */
  view: unknown,
): { setMax: SetMax | undefined; said: string | undefined } {
  const [said, say] = useState<string>();
  const focusSentence = useRef(false);
  const spokenFor = useRef<unknown>(undefined);
  const setMax: SetMax | undefined = write
    ? (next, focus) => {
        // Only a higher maximum makes the remembered number of stores out of date (it would hold the plan back from the variant that now fits); forgotten once the write went through.
        const higher = next(max) > max;
        if (focus) focusSentence.current = true;
        say(undefined);
        // A write that fails leaves the setting as it was (the stepper then shows the old value) and the focus where it is.
        void Promise.resolve(write(next)).then(
          () => higher && ui.clearStoreCount(),
          () => {
            focusSentence.current = false;
          },
        );
      }
    : undefined;
  useEffect(() => {
    if (!focusSentence.current) return;
    focusSentence.current = false;
    say(tr("shopMaxRaised", { n: max }));
    spokenFor.current = view;
    root.current?.querySelector<HTMLElement>(".rz-sp-satz")?.focus();
  }, [max]);
  // Said once: the next plan that is drawn takes it away again.
  useEffect(() => {
    if (spokenFor.current !== undefined && spokenFor.current !== view) {
      spokenFor.current = undefined;
      say(undefined);
    }
  }, [view]);
  return { setMax, said };
}

const stores = (n: number): string => tr(n === 1 ? "shopMaxOne" : "shopMaxMany", { n });

/** "At most 3 stores" with arrows; at 1 and at the highest value the setting allows the arrow is dimmed. */
export function MaxStepper({ max, onSet }: { max: number; onSet: SetMax }) {
  return (
    <div class="rz-sp-max-wahl" role="group" aria-labelledby="rz-sp-max-name">
      <span class="rz-leise" id="rz-sp-max-name">
        {tr("shopMaxLabel")}
      </span>
      <Stepper
        value={stores(max)}
        prevLabel={tr("shopMaxLess")}
        nextLabel={tr("shopMaxMore")}
        onPrev={() => onSet((n) => n - 1)}
        onNext={() => onSet((n) => n + 1)}
        prevOff={max <= 1}
        nextOff={max >= MAX_STORES}
      />
    </div>
  );
}

/**
 * Under the sentence "You chose items at … more than your maximum of 3" when more stores are chosen by hand than the maximum: the button that raises the maximum when that is enough,
 * else a button per chosen store that opens an item chosen there, so the user decides which store to give up. Nothing otherwise.
 */
export function MaxOver(p: { view: PlanView; mode: PlanMode; onSet?: SetMax; onSheet?: (ref: PriceSheetRef) => void }) {
  const note = maxNotice(pinnedCount(p.view.pins), p.view.search.maxStores, p.mode);
  if (!note) return null;
  const { onSet, onSheet } = p;
  if (note.raiseTo !== null) {
    const to = note.raiseTo;
    return onSet ? (
      <button type="button" class="rz-knopf rz-sp-max-knopf" onClick={() => onSet(() => to, true)}>
        {tr("shopMaxRaise", { n: to })}
      </button>
    ) : null;
  }
  return (
    <div class="rz-sp-max-zurueck">
      <p class="rz-leise">{tr("shopMaxTakeBack", { top: MAX_STORES })}</p>
      {onSheet && (
        <ul class="rz-sp-max-liste">
          {pinnedStops(p.view).map((s) => (
            <li key={s.store}>
              <button type="button" class="rz-knopf" onClick={() => onSheet(sheetOf(p.view.stores, s.item))}>
                {tr("shopMaxTakeBackStore", { store: s.store, item: s.name })}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
