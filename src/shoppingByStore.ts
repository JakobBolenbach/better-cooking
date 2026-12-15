// The shopping list by store (#646): the open rows of the list sorted into the stores of the plan the page "Shopping plan" shows, with the price of
// the plan's line next to a row. Nothing is priced again: a row finds its line by the planner's item (`LineView.item`, the place of the item in the planner's list;
// `listItems` in src/shopPlanItems.ts says which item an open line went into), never by the ingredient key alone, because one key can be several items (a can
// and loose goods). Pure, no Obsidian. Tested in tests/shoppingByStore.test.ts.
import { groupByAisle } from "./aisles";
import { cents } from "./money";
import type { ListItems } from "./shopPlanItems";
import type { LineView, PlanView } from "./shopPlanView";
import type { ShoppingRow } from "./shoppingEdit";

/** A row of a store section with the plan line it is priced by. */
export interface StoreItem {
  row: ShoppingRow;
  line: LineView;
  /** The line prices several rows of the list at once (the plan merged them); only the first of them in the order of the list carries the price, the others are inside it. */
  included: boolean;
}

export interface StoreGroup {
  store: string;
  /** The sum of the lines the rows shown are priced by (each line once): what these rows cost, not the plan's own subtotal (a row checked off no longer counts). */
  sum: number;
  items: StoreItem[];
}

export interface ByStore {
  /** The stores of the plan in the plan's order; a store without a row to show is left out. */
  sections: StoreGroup[];
  /** The rows no store of the plan prices, in the order of the list. */
  unpriced: ShoppingRow[];
  /** Rows with a price and the rows that count (water of a recipe, which the plan leaves out on purpose, is neither listed nor counted), for "4 of 12 with price". */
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

/** Which item each open line went into, by the line as written: a line written twice has its items in order. */
export type RowItems = ReadonlyMap<string, readonly (number | null | undefined)[]>;

export function rowItems(list: Pick<ListItems, "lines" | "itemOf">): RowItems {
  const by = new Map<string, (number | null | undefined)[]>();
  list.lines.forEach((raw, n) => by.set(raw, [...(by.get(raw) ?? []), list.itemOf[n]]));
  return by;
}

interface Slot {
  store: string;
  line: LineView;
}

/** The lines of the plan by item. */
function slotsByItem(view: PlanView): Map<number, Slot> {
  const by = new Map<number, Slot>();
  for (const st of view.stores)
    if (!st.nothingToBuy)
      for (const line of st.lines) if (line.item !== undefined) by.set(line.item, { store: st.name, line });
  return by;
}

/**
 * The open rows by store of the plan. `items` says which planner item each row is part of (`rowItems` of the list the plan was made from, which may be an earlier
 * state of the list: rows checked off since are simply not given). Rows of one item share its line, the first in the order given carries the price; a row whose
 * item the plan does not price is unpriced; a row the plan leaves out on purpose (water of a recipe) is neither listed nor counted.
 */
export function groupByStore(rows: readonly ShoppingRow[], view: PlanView, items: RowItems): ByStore {
  const slots = slotsByItem(view);
  const taken = new Map<string, number>();
  const seen = new Set<number>();
  const placed = new Map<string, StoreItem[]>();
  const unpriced: ShoppingRow[] = [];
  let priced = 0;
  let open = 0;
  for (const row of rows) {
    const n = taken.get(row.raw) ?? 0;
    taken.set(row.raw, n + 1);
    const item = items.get(row.raw)?.[n];
    if (item === null) continue;
    open++;
    const slot = item === undefined ? undefined : slots.get(item);
    if (item === undefined || !slot) {
      unpriced.push(row);
      continue;
    }
    priced++;
    const included = seen.has(item);
    seen.add(item);
    placed.set(slot.store, [...(placed.get(slot.store) ?? []), { row, line: slot.line, included }]);
  }
  const sections = view.stores.flatMap((st) => {
    const list = placed.get(st.name);
    if (!list) return [];
    const sum = [...new Set(list.map((i) => i.line))].reduce((t, l) => t + l.price, 0);
    return [{ store: st.name, sum: cents(sum), items: inAisleOrder(list) }];
  });
  return { sections, unpriced, priced, open };
}

/** The rows of one store in the order of the walk through it; the rows keep their object, so the order of the rest of the list is not touched. */
function inAisleOrder(items: StoreItem[]): StoreItem[] {
  const byRow = new Map(items.map((i) => [i.row, i]));
  return groupByAisle(items.map((i) => i.row)).flatMap((g) => g.rows.flatMap((r) => byRow.get(r) ?? []));
}

/** What the plan line at the top says: the stores the rows are bought at, what these rows cost (the sum of the sections, not the plan page's total with travel) and how many open rows have a price. */
export interface PlanSummary {
  stores: string[];
  total: number;
  priced: number;
  open: number;
  /** A line the sum holds is an estimate: the line says "ca." */
  estimated: boolean;
}

export function planSummary(all: ByStore): PlanSummary {
  return {
    stores: all.sections.map((s) => s.store),
    total: cents(all.sections.reduce((t, s) => t + s.sum, 0)),
    priced: all.priced,
    open: all.open,
    estimated: all.sections.some((s) => s.items.some((i) => !i.included && isEstimate(i.line))),
  };
}

/** The oldest day a price of these lines was seen, also over the parts of a mixed buy. */
export function oldestSeenOf(lines: readonly LineView[]): string | undefined {
  return lines
    .flatMap((l) => [l.seen, ...(l.parts ?? []).map((p) => p.seen)])
    .filter((d): d is string => !!d)
    .sort()[0];
}

/** The oldest day a price of the store's rows was seen (the date the heading names). */
export const oldestSeen = (items: readonly StoreItem[]): string | undefined => oldestSeenOf(items.map((i) => i.line));
