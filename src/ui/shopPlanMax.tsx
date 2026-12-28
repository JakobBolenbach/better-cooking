// The maximum of stores on the page "Shopping plan" (#675): the setting as a small stepper beside the kinds of plan, and, under the sentence of the recommendation, the way out when more stores
// are chosen by hand than the maximum allows (raise it; the way back per store is in src/ui/shopPlanChoice.tsx). The stepper is the only place where the user sets `shopMaxStores` (#705); the plan is worked out again at once. Part of the UI from
// src/ui/shopPlanPage.tsx (Preact).
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { shortDay } from "../fetchBar";
import { language, tr, type Key } from "../i18n";
import { maxNotice, pinnedCount } from "../shopMaxNotice";
import type { PlanView } from "../shopPlanView";
import type { CoverWhy, StoreCover } from "../shopStoreCover";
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

const WHY: Record<CoverWhy, Key> = {
  ended: "shopCoverEnded",
  coming: "shopCoverComing",
  notFetched: "shopCoverNotFetched",
  noPrices: "shopCoverNoPrices",
  offersOnly: "shopCoverOffersOnly",
  damaged: "shopCoverDamaged",
  blocked: "shopCoverBlocked",
  paused: "shopCoverPaused",
  noMatch: "shopCoverNoMatch",
};

function headText({ total, priced }: StoreCover): string {
  if (total === 0) return tr("shopCoverNone");
  if (total === 1) return tr(priced ? "shopCoverOnlyOne" : "shopCoverOnlyNone");
  if (priced === total) return tr("shopCoverAll", { n: total });
  const key = priced === 0 ? "shopCoverZero" : priced === 1 ? "shopCoverFirst" : "shopCoverSome";
  return tr(key, { n: total, k: priced });
}

/** "2 of 4 stores have prices for your list. Penny, Lidl: offers ended." One short paragraph: two lines on a phone in the usual case. */
function coverText(cover: StoreCover): string {
  const reasons = cover.without.map((w) => {
    const date = w.from ? shortDay(w.from, language()) : "";
    return `${w.names.join(", ")}: ${tr(WHY[w.why], { date })}.`;
  });
  return [headText(cover), ...reasons].join(" ");
}

/**
 * "At most 3 stores" with arrows: the stored value, from 1 up to `top`, the number of stores the user uses (the plan visits no more of them than have prices for the list). At `top` the arrow up is
 * off and points to the line below, which says how many of the stores have prices (`cover`, unset until the plan is worked out). A stored value above `top` is kept and shown; the arrow down leads
 * into the range.
 */
export function MaxStepper(p: { max: number; top?: number; cover?: StoreCover; onSet: SetMax }) {
  const { max, top, cover, onSet } = p;
  const atTop = top !== undefined && max >= top;
  return (
    <>
      <div class="rz-sp-max-wahl" role="group" aria-labelledby="rz-sp-max-name">
        <span class="rz-leise" id="rz-sp-max-name">
          {tr("shopMaxLabel")}
        </span>
        <Stepper
          value={stores(max)}
          prevLabel={tr("shopMaxLess")}
          nextLabel={tr("shopMaxMore")}
          onPrev={() => onSet((n) => Math.max(1, Math.min(n - 1, top || n)))}
          onNext={() => onSet((n) => n + 1)}
          prevOff={max <= 1 || top === 0}
          nextOff={atTop}
          nextDescribedBy={atTop && cover ? "rz-sp-max-grenze" : undefined}
        />
      </div>
      {cover && (
        <p class="rz-leise rz-sp-max-grenze" id="rz-sp-max-grenze" data-max-cover>
          {coverText(cover)}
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
