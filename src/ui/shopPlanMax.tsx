// The maximum of stores on the page "Shopping plan" (#675): the setting as a small stepper beside the kinds of plan, and, under the sentence of the recommendation, the way out when more stores
// are chosen by hand than the maximum allows (raise it; the way back per store is in src/ui/shopPlanChoice.tsx). The stepper is the only place where the user sets `shopMaxStores` (#705); the plan is worked out again at once. Part of the UI from
// src/ui/shopPlanPage.tsx (Preact).
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { maxNotice, pinnedCount } from "../shopMaxNotice";
import type { PlanView } from "../shopPlanView";
import type { PlanMode, ShopPlanUi } from "./shopPlanUi";
import { Stepper } from "./stepper";

/** Changes the maximum: gets the value the setting has now and says the new one. `focus`: the sentence takes the focus once the plan is drawn again (the button that was tapped is gone). */
export type SetMax = (next: (current: number) => number, focus?: boolean) => void;

/**
 * Writing the maximum from the plan page: the setting is written through the host (`onMaxStores`); the app draws the page again with the new settings,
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

/** Why the arrow ends where it does: how many stores the plan could visit. */
const topText = (top: number): string =>
  tr(top < 1 ? "shopMaxTopNone" : top === 1 ? "shopMaxTopOne" : "shopMaxTopMany", { n: top });

/**
 * "At most 3 stores" with arrows; at 1 and at `top`, the number of stores the plan could visit, the arrow is dimmed (more would mean the same) and a quiet line names that number; the arrow keeps
 * its label and points to the line. A stored maximum above `top` is kept as it is and shown as `top`: it is no limit then, and the arrows go from there. With no store to visit (`top` below 1)
 * the stored value is shown, both arrows are off and the line says no store has prices yet. `bestOnly` ("Only these stores", where the maximum does not apply): a quiet line says so.
 */
export function MaxStepper(p: { max: number; top?: number; onSet: SetMax; bestOnly?: boolean }) {
  const { max, top, onSet, bestOnly } = p;
  const limit = top !== undefined && top >= 1 ? top : undefined;
  const at = (n: number): number => (limit === undefined ? n : Math.max(1, Math.min(n, limit)));
  const shown = at(max);
  const atTop = top !== undefined && shown >= top;
  return (
    <>
      <div
        class="rz-sp-max-wahl"
        role="group"
        aria-labelledby="rz-sp-max-name"
        aria-describedby={bestOnly ? "rz-sp-max-modus" : undefined}
      >
        <span class="rz-leise" id="rz-sp-max-name">
          {tr("shopMaxLabel")}
        </span>
        <Stepper
          value={stores(shown)}
          prevLabel={tr("shopMaxLess")}
          nextLabel={tr("shopMaxMore")}
          onPrev={() => onSet((n) => at(n) - 1)}
          onNext={() => onSet((n) => at(n) + 1)}
          prevOff={shown <= 1 || (top !== undefined && top < 1)}
          nextOff={atTop}
          nextDescribedBy={atTop ? "rz-sp-max-grenze" : undefined}
        />
      </div>
      {bestOnly && (
        <p class="rz-leise rz-sp-max-grenze" id="rz-sp-max-modus" data-max-mode>
          {tr("shopMaxBestOnly")}
        </p>
      )}
      {atTop && (
        <p class="rz-leise rz-sp-max-grenze" id="rz-sp-max-grenze" data-max-top>
          {topText(top)}
        </p>
      )}
    </>
  );
}

/** Under the sentence "You chose items at … more than your maximum of 3" when more stores are chosen by hand than the maximum: the button that raises the maximum to the number of chosen stores. Nothing otherwise. */
export function MaxOver(p: { view: PlanView; mode: PlanMode; onSet?: SetMax }) {
  const note = maxNotice(pinnedCount(p.view.pins), p.view.search.maxStores, p.mode);
  if (!note || !p.onSet) return null;
  const { onSet } = p;
  return (
    <button type="button" class="rz-knopf rz-sp-max-knopf" onClick={() => onSet(() => note.raiseTo, true)}>
      {tr("shopMaxRaise", { n: note.raiseTo })}
    </button>
  );
}
