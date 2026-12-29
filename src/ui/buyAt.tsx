// "Buy at" in the price sheet (#659, #673): what the sheet offers (the stores of the plan first, then the other used stores of the Stores note, "Automatic" for the way back) and the write.
// A tap writes the choice (the pin of the item to the store, src/itemStorePins.ts) and closes the sheet; the plan is worked out again with it and the focus goes to the item's row
// in its new store (or the heading of that store), not to the root of the app. Part of the UI (Preact); the lists are made by `buyAtOf` from the plan view, the rows are drawn
// by src/ui/buyAtChoice.tsx.
import { useEffect, useRef } from "preact/hooks";
import { language, tr } from "../i18n";
import { ordinal } from "../ordinal";
import type { PlanView } from "../shopPlanView";
import type { StorePrice } from "../shopPlanStorePrices";
import { isEstimate, mainStore } from "../shoppingByStore";
import { wouldExceed } from "../shopMaxNotice";
import { sheetNoPrice } from "../shopPlanChoice";
import { standInWords } from "./shoppingByStore";

/** Where the focus goes after a choice: found in the page once the plan is drawn again. */
export type FindFocus = (doc: Document) => HTMLElement | null;

/** What the sheet of one item offers: the stores in the order to show them, the store chosen now (none: the plan decides) and the write. */
export interface BuyAt {
  stops: string[];
  others: string[];
  current?: string;
  /** The store "Automatic" stands for ("Automatic · Aldi Nord"; with `noPrice` the plan has no price for the item there, which the sentence above the rows says); unset when the item is chosen by hand or the plan carries it nowhere (see `autoOf`). */
  auto?: { store: string; noPrice?: true };
  /** The usable price of the item per store, the one the plan is made from; a store without one is not there. */
  prices: Record<string, StorePrice>;
  /** A quiet line per store whose choice would go over the maximum of stores ("your 4th chosen store, maximum 3", #675); none in "Only these stores". */
  over: Record<string, string>;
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

/**
 * The store "Automatic" means for an item: the store where the list and the plan carry it now (the store of its line), else, for an item without a price, the store the list puts it
 * in (`mainStore`, the one rule of src/shoppingByStore.ts) marked `noPrice`; none when the plan carries it nowhere. Not asked while a store is chosen by hand.
 */
export function autoOf(view: PlanView, item: number): { store: string; noPrice?: true } | undefined {
  if (view.pins[item]) return undefined;
  const at = view.stores.find((s) => !s.nothingToBuy && s.lines.some((l) => l.item === item));
  if (at) return { store: at.name };
  const home = mainStore(view);
  // A store visited only for the items chosen by hand is not where the list puts an item without a price: say nothing.
  return home && !view.stores.find((st) => st.name === home)?.pinOnly ? { store: home, noPrice: true } : undefined;
}

/**
 * What the sheet of an item without a line says (#690): where the plan buys it and has no price ("No price at Penny."), the cheapest price of another store, and why the store is in the
 * plan when a choice by hand did it; the estimate of the row with its source (#732); "no price is known" when there is none at all.
 */
export function noPriceNote(view: PlanView, item: number): string {
  const m = view.missing.find((x) => x.index === item);
  const store = view.pins[item] ?? autoOf(view, item)?.store;
  const standIn = view.standIns[item];
  const nowhere = !standIn && !!m && !m.elsewhere && !m.substitute && m.why?.kind === "none";
  const counted = standIn && { ...standInWords(standIn), from: standIn.from };
  return sheetNoPrice(view, item, store, nowhere, counted);
}

/** The item's price per store as the sheet shows it: the lookup's usable price, and for a store whose line carries the item the price of that line, so the sheet and the row say the same ("ca." included). */
function pricesAt(view: PlanView, item: number): Record<string, StorePrice> {
  const out = { ...(view.storePrices[item] ?? {}) };
  for (const st of view.stores) {
    const lines = st.lines.filter((l) => l.item === item);
    if (lines.length === 0) continue;
    out[st.name] = {
      price: lines.reduce((t, l) => t + l.price, 0),
      ...(lines.some((l) => isEstimate(l)) ? { estimate: true as const } : {}),
    };
  }
  return out;
}

/** For every store that is no choice of another item yet: the line when choosing it for this item would go over the maximum of stores. */
function overLines(view: PlanView, item: number): Record<string, string> {
  const out: Record<string, string> = {};
  const max = view.search.maxStores;
  for (const name of [...view.stores.map((s) => s.name), ...view.otherStores]) {
    const n = wouldExceed(view.pins, item, name, max);
    if (n !== null) out[name] = tr("shopMaxWould", { n: ordinal(n, language()), max });
  }
  return out;
}

/** The choice of an item: the stops of the plan (where it buys something, or where an item was chosen), then every other used store. */
export function buyAtOf(
  view: PlanView,
  item: number,
  write: ((item: string, store: string | null, was?: string) => void) | undefined,
  /** Where the focus goes after the plan is drawn again; unset: nowhere. `rows`: the page has rows of items (the list by store), else it has only headings and "Automatic" has no target. */
  focus: { remember: (find: FindFocus) => void; rows: boolean } | undefined,
  /** "Only these stores": the user picks the stores there and the maximum does not apply (no line about it). */
  mode: "atMost" | "chosen",
): BuyAt | undefined {
  const name = view.itemNames[item];
  if (!write || name === undefined) return undefined;
  const current = view.pins[item];
  const auto = autoOf(view, item);
  return {
    stops: view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name),
    others: [...view.stores.filter((s) => s.nothingToBuy).map((s) => s.name), ...view.otherStores],
    ...(current ? { current } : {}),
    ...(auto ? { auto } : {}),
    prices: pricesAt(view, item),
    over: mode === "chosen" ? {} : overLines(view, item),
    pick: (store) => {
      if (focus && (store !== undefined || focus.rows)) focus.remember(movedFocus(item, store));
      write(name, store ?? null, current);
    },
  };
}
