// The shopping list by store (#646): the open rows of the list sorted into the stores of the plan the page "Shopping plan" shows, with the price of
// the plan's line next to a row. Nothing is priced again: a row finds its line by the planner's item key (`LineView.key`, the key `plannerKeyOf` gives the
// list line) and takes the price from it. Pure, no Obsidian. Tested in tests/shoppingByStore.test.ts.
import { groupByAisle } from "./aisles";
import { cents } from "./money";
import { plannerKeyOf } from "./shopPlanItems";
import type { LineView, PlanView } from "./shopPlanView";
import type { ShoppingRow } from "./shoppingEdit";
import { readItemLine } from "./shopping";

/** A row of a store section with the plan line it is priced by. */
export interface StoreItem {
  row: ShoppingRow;
  line: LineView;
  /** The line prices several rows of the list at once (the plan merged them); only the first of them carries the price, the others are inside it. */
  included: boolean;
}

export interface StoreGroup {
  store: string;
  /** The plan's subtotal of the store; of the rows shown only when the list is filtered. */
  sum: number;
  items: StoreItem[];
}

export interface ByStore {
  /** The stores of the plan in the plan's order; a store without a row to show is left out. */
  sections: StoreGroup[];
  /** The rows no store of the plan prices, in the order of the list. */
  unpriced: ShoppingRow[];
  /** Rows with a price and all rows given, for "4 of 12 with price". */
  priced: number;
  open: number;
}

/** The price is an estimate (a guess from piece weights, spoons and the like, or a substitute product): shown as "ca.". */
export const isEstimate = (l: LineView): boolean =>
  !!(
    l.substitute ||
    l.estimated ||
    l.estimatedNeed ||
    l.estimatedAll ||
    l.estimatedPieces ||
    l.unchecked ||
    l.parts?.some((p) => p.substitute)
  );

interface Slot {
  store: string;
  line: LineView;
}

/** The lines of the plan by planner key, in the order of the plan (stores, then lines). */
function slotsByKey(view: PlanView): Map<string, Slot[]> {
  const byKey = new Map<string, Slot[]>();
  for (const st of view.stores) {
    if (st.nothingToBuy) continue;
    for (const line of st.lines) byKey.set(line.key, [...(byKey.get(line.key) ?? []), { store: st.name, line }]);
  }
  return byKey;
}

/**
 * The open rows by store of the plan. Rows of one item (the list keeps "Eier" and "Eier, Größe M" apart, the plan may merge them) meet the lines of that
 * item in order; rows beyond the lines are inside the last line's price. A row without a line, or with a key the plan does not know, is unpriced.
 * `partial`: only some rows of the list are given (a recipe filter), so the subtotal is that of the rows shown.
 */
export function groupByStore(rows: readonly ShoppingRow[], view: PlanView, partial = false): ByStore {
  const slots = slotsByKey(view);
  const seen = new Map<string, number>();
  const placed = new Map<string, StoreItem[]>();
  const unpriced: ShoppingRow[] = [];
  let priced = 0;
  for (const row of rows) {
    const item = readItemLine(row.raw);
    const key = item ? plannerKeyOf(item) : undefined;
    const found = key === undefined ? undefined : slots.get(key);
    if (!found?.length || key === undefined) {
      unpriced.push(row);
      continue;
    }
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const slot = found[Math.min(n, found.length - 1)];
    priced++;
    placed.set(slot.store, [...(placed.get(slot.store) ?? []), { row, line: slot.line, included: n >= found.length }]);
  }
  const sections = view.stores.flatMap((st) => {
    const items = placed.get(st.name);
    if (!items) return [];
    const shown = [...new Set(items.map((i) => i.line))].reduce((sum, l) => sum + l.price, 0);
    return [{ store: st.name, sum: partial ? cents(shown) : st.sum, items: inAisleOrder(items) }];
  });
  return { sections, unpriced, priced, open: rows.length };
}

/** The rows of one store in the order of the walk through it; the rows keep their object, so the order of the rest of the list is not touched. */
function inAisleOrder(items: StoreItem[]): StoreItem[] {
  const byRow = new Map(items.map((i) => [i.row, i]));
  return groupByAisle(items.map((i) => i.row)).flatMap((g) => g.rows.map((r) => byRow.get(r)!));
}

/** What the plan line at the top says: the stores the plan buys at, its total (the plan page's number) and how many open rows have a price. */
export interface PlanSummary {
  stores: string[];
  total: number;
  priced: number;
  open: number;
}

export function planSummary(view: PlanView, all: ByStore): PlanSummary {
  return {
    stores: view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name),
    total: view.shown,
    priced: all.priced,
    open: all.open,
  };
}
