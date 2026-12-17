// "Buy at" in the price sheet (#659, #673): what the sheet offers (the stores of the plan first, then the other used stores of the Stores note, "Automatic" for the way back) and the write.
// A tap writes the choice (the pin of the item to the store, src/itemStorePins.ts) and closes the sheet; the plan is worked out again with it and the focus goes to the item's row
// in its new store (or the heading of that store), not to the root of the app. Part of the UI (Preact); the lists are made by `buyAtOf` from the plan view, the rows are drawn
// by src/ui/buyAtChoice.tsx.
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import type { PlanView } from "../shopPlanView";

/** Where the focus goes after a choice: found in the page once the plan is drawn again. */
export type FindFocus = (doc: Document) => HTMLElement | null;

/** What the sheet of one item offers: the stores in the order to show them, the store chosen now (none: the plan decides) and the write. */
export interface BuyAt {
  stops: string[];
  others: string[];
  current?: string;
  /** The store the plan buys the item at while no store is chosen by hand ("Automatic · Aldi Nord"); unset when the item is chosen by hand or the plan does not buy it. */
  auto?: string;
  /** The item's price per store, where the plan has one (a line of the item there, or the cheapest store elsewhere). */
  prices: Record<string, number>;
  /** A store, or none for "Automatic". */
  pick: (store: string | undefined) => void;
}

/** The row of an item (by its place in the plan's items) in the list by store, else the heading of its store; the plan page has headings only. */
export const movedFocus =
  (item: number, store: string | undefined): FindFocus =>
  (doc) => {
    const head = store
      ? ([...doc.querySelectorAll<HTMLElement>("[data-store]")].find((h) => h.dataset.store === store) ?? null)
      : null;
    const scope = head?.closest("section") ?? doc;
    const row = scope.querySelector<HTMLElement>(`.rz-ek-zeile[data-item="${item}"]`);
    return row?.querySelector<HTMLElement>(".rz-ek-text") ?? head;
  };

/** May the focus be moved? Only while it is where closing the sheet left it: nowhere (body), on the root of the app, or on `settled`, what had the focus when the sheet was gone (the opener); never out of another row or a field. */
export const mayMove = (doc: Document, settled?: Element | null): boolean => {
  const a = doc.activeElement;
  return !a || a === doc.body || a.matches(".rz-app") || a === settled;
};

/**
 * Focuses what `find` names as soon as the plan is drawn again (`trigger` changes); gives up when nothing changes within a few seconds (a write that did nothing). `sheetOpen` says
 * whether the price sheet is shown: when it closes the element with the focus is remembered, and only a focus still there (or nowhere) is moved.
 */
export function useMovedFocus(trigger: unknown, sheetOpen: boolean): (find: FindFocus) => void {
  const want = useRef<FindFocus | null>(null);
  const settled = useRef<Element | null>(null);
  const timer = useRef<number>();
  useEffect(() => {
    if (!sheetOpen) settled.current = (typeof activeDocument === "undefined" ? document : activeDocument).activeElement;
  }, [sheetOpen]);
  useEffect(() => {
    const find = want.current;
    if (!find) return;
    const doc = activeDocument;
    const el = find(doc);
    if (!el) return;
    want.current = null;
    if (mayMove(doc, settled.current)) el.focus();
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

/** What the plan knows of the item's price per store: the lines of the item in the stores of the plan, and the cheapest store outside it when one sells it. */
export function pricesOf(view: PlanView, item: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of view.stores) for (const l of s.lines) if (l.item === item) out[s.name] = (out[s.name] ?? 0) + l.price;
  const e = view.missing.find((m) => m.index === item)?.elsewhere;
  if (e && out[e.store] === undefined) out[e.store] = e.price;
  return out;
}

/** The choice of an item: the stops of the plan (where it buys something, or where an item was chosen), then every other used store. */
export function buyAtOf(
  view: PlanView,
  item: number,
  write: ((item: string, store: string | null, was?: string) => void) | undefined,
  /** Where the focus goes after the plan is drawn again; unset: nowhere. `rows`: the page has rows of items (the list by store), else it has only headings and "Automatic" has no target. */
  focus?: { remember: (find: FindFocus) => void; rows: boolean },
  /** The store whose line opened the sheet: where the plan buys the item. */
  at?: string,
): BuyAt | undefined {
  const name = view.itemNames[item];
  if (!write || name === undefined) return undefined;
  const current = view.pins[item];
  return {
    stops: view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name),
    others: [...view.stores.filter((s) => s.nothingToBuy).map((s) => s.name), ...view.otherStores],
    ...(current ? { current } : at && view.stores.some((s) => s.name === at) ? { auto: at } : {}),
    prices: pricesOf(view, item),
    pick: (store) => {
      if (focus && (store !== undefined || focus.rows)) focus.remember(movedFocus(item, store));
      write(name, store ?? null, current);
    },
  };
}
