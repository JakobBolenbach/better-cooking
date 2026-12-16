// "Buy at" in the price sheet (#659): the stores of the plan first, then the other used stores of the Stores note, and "As the plan" for the way back; one choice, so a radio group.
// A tap writes the choice (the pin of the item to the store, src/itemStorePins.ts) and closes the sheet; the plan is worked out again with it and the focus goes to the item's row
// in its new store (or the heading of that store), not to the root of the app. Part of the UI (Preact); the lists are made by `buyAtOf` from the plan view.
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import type { PlanView } from "../shopPlanView";
import { Disclosure } from "./disclosure";

/** Where the focus goes after a choice: found in the page once the plan is drawn again. */
export type FindFocus = (doc: Document) => HTMLElement | null;

/** What the sheet of one item offers: the stores in the order to show them, the store chosen now (none: the plan decides) and the write. */
export interface BuyAt {
  stops: string[];
  others: string[];
  current?: string;
  /** A store, or none for "As the plan". */
  pick: (store: string | undefined) => void;
}

/** More used stores than this are folded under "More stores" (a phone has no room for a long row of buttons). */
const FOLD_OVER = 4;

/** The row of an item in the list by store (its name), else the heading of the store; the plan page has headings only. */
export const movedFocus =
  (name: string, store: string | undefined): FindFocus =>
  (doc) => {
    const head = store
      ? ([...doc.querySelectorAll<HTMLElement>("[data-store]")].find((h) => h.dataset.store === store) ?? null)
      : null;
    const scope = head?.closest("section") ?? doc;
    const rows = [...scope.querySelectorAll<HTMLElement>(".rz-ek-zeile")];
    const row = rows.find((li) => li.querySelector(".rz-ek-name")?.textContent === name);
    return row?.querySelector<HTMLElement>(".rz-ek-text") ?? head;
  };

/** Focuses what `find` names as soon as the plan is drawn again (`trigger` changes); gives up when nothing changes within a few seconds (a write that did nothing). */
export function useMovedFocus(trigger: unknown): (find: FindFocus) => void {
  const want = useRef<FindFocus | null>(null);
  const timer = useRef<number>();
  useEffect(() => {
    const find = want.current;
    if (!find) return;
    const el = find(activeDocument);
    if (!el) return;
    want.current = null;
    el.focus();
  }, [trigger]);
  return (find) => {
    want.current = find;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => (want.current = null), 4000);
  };
}

/** What the sheet of an item without a line says: no price in this plan, or, when no store has one at all, that no price is known. */
export function noPriceNote(view: PlanView, item: number): string {
  const m = view.missing.find((x) => x.index === item);
  return m && !m.elsewhere && !m.substitute && m.why?.kind === "none"
    ? tr("listSheetNoPriceAnywhere")
    : tr("listSheetNoPriceText");
}

/** The choice of an item: the stops of the plan (where it buys something, or where an item was chosen), then every other used store. */
export function buyAtOf(
  view: PlanView,
  item: number,
  write: ((item: string, store: string | null, was?: string) => void) | undefined,
  remember?: (find: FindFocus) => void,
): BuyAt | undefined {
  const name = view.itemNames[item];
  if (!write || name === undefined) return undefined;
  const current = view.pins[item];
  return {
    stops: view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name),
    others: [...view.stores.filter((s) => s.nothingToBuy).map((s) => s.name), ...view.otherStores],
    ...(current ? { current } : {}),
    pick: (store) => {
      remember?.(movedFocus(name, store));
      write(name, store ?? null, current);
    },
  };
}

function Choice({ label, on, pick }: { label: string; on: boolean; pick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} class="rz-knopf rz-knopf-klein rz-kaufen-wahl" onClick={pick}>
      {label}
    </button>
  );
}

export function BuyAtChoice({ buy }: { buy: BuyAt }) {
  const fold = buy.others.length > FOLD_OVER;
  const store = (name: string) => (
    <Choice key={name} label={name} on={name === buy.current} pick={() => buy.pick(name)} />
  );
  return (
    <div class="rz-sp-text rz-preis-kaufen">
      <span class="rz-sp-name" id="rz-kaufen-titel">
        {tr("shopBuyAt")}
      </span>
      <span class="rz-sp-wahlzeile" role="radiogroup" aria-labelledby="rz-kaufen-titel">
        {buy.stops.map(store)}
        {!fold && buy.others.map(store)}
        <Choice label={tr("shopBuyAsPlan")} on={buy.current === undefined} pick={() => buy.pick(undefined)} />
      </span>
      {fold && (
        <Disclosure
          class="rz-kaufen-mehr"
          closedLabel={tr("shopBuyMore")}
          openLabel={tr("shopBuyMore")}
          startOpen={buy.current !== undefined && buy.others.includes(buy.current)}
        >
          <span class="rz-sp-wahlzeile" role="radiogroup" aria-labelledby="rz-kaufen-titel">
            {buy.others.map(store)}
          </span>
        </Disclosure>
      )}
    </div>
  );
}
