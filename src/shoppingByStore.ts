// The shopping list by store (#646): the open rows of the list sorted into the stores of the plan the page "Shopping plan" shows, with the price of
// the plan's line next to a row. Nothing is priced again: a row finds its line by the planner's item (`LineView.item`, the place of the item in the planner's list;
// `listItems` in src/shopPlanItems.ts says which item an open line went into), never by the ingredient key alone, because one key can be several items (a can
// and loose goods). Pure, no Obsidian. Tested in tests/shoppingByStore.test.ts.
import { groupByAisle } from "./aisles";
import { EPS, cents } from "./money";
import type { ListItems } from "./shopPlanItems";
import type { LineView, PlanView } from "./shopPlanView";
import type { ShoppingRow } from "./shoppingEdit";

/** A row of a store section with the plan line it is priced by. */
export interface StoreItem {
  row: ShoppingRow;
  /** The plan line that prices the row; unset for an item without a price, which the plan sends to a store anyway (see `groupByStore`): the row shows no price. */
  line?: LineView;
  /** The planner's item the row is part of; unset for a row the plan does not know (no sheet for it). */
  item?: number;
  /** The line prices several rows of the list at once (the plan merged them); only the first of them in the order of the list carries the price, the others are inside it. */
  included: boolean;
}

export interface StoreGroup {
  store: string;
  /** The sum of the lines the rows shown are priced by (each line once): what these rows cost, not the plan's own subtotal (a row checked off no longer counts). */
  /** Unset where no row is priced: the heading then shows no sum, not "0,00 €". */
  sum?: number;
  /** Set where an item of the store has no known price (none, or a substitute's guess): what the heading says it counts (#718). */
  count?: SumCount;
  /** A price in the sum is an estimate: the heading says "ca.". */
  estimated?: boolean;
  items: StoreItem[];
}

/** Items in a sum and items of the store; one item counts once however many rows it is. */
export interface SumCount {
  priced: number;
  of: number;
}

/** What the heading of a store says about its sum, on the list and on the plan page. */
export interface SumParts {
  estimated: boolean;
  count?: SumCount;
}

/** `of` is the number of items of the store; a substitute product's price is no known price (`isKnownPrice`, ADR 0016 A2). */
function sumParts(lines: readonly LineView[], of: number): SumParts {
  const priced = lines.filter(isKnownPrice).length;
  return { estimated: lines.some(isEstimate), ...(priced < of ? { count: { priced, of } } : {}) };
}

export interface ByStore {
  /** The stores of the plan in the plan's order; a store without a row to show is left out. */
  sections: StoreGroup[];
  /** Only in a plan without any stop (no store buys anything): the rows of the list as they are, in the order of the list. With a stop, an item without a price is a row of a store section. */
  unpriced: ShoppingRow[];
  /** Items with a price and the items that count (water of a recipe, which the plan leaves out on purpose, is neither listed nor counted), for "4 of 12 items"; one item counts once however many rows it is. */
  priced: number;
  open: number;
  /** What the plan line says: the same function as the plan page's top total (`lineTotals`). */
  totals: LineTotals;
}

/** The fields of a line of the plan or of its view that make a price an estimate (the planner's `PlanLine` and the page's `LineView` have them under the same names). */
export interface EstimateFields {
  substitute?: unknown;
  estimated?: unknown;
  estimatedNeed?: unknown;
  estimatedAll?: unknown;
  estimatedPieces?: unknown;
  converted?: unknown;
  unchecked?: unknown;
  parts?: readonly { substitute?: unknown }[];
}

/** The price is an estimate (a guess from piece weights, spoons and the like, a substitute product, a pack count that could not be checked): shown as "ca.". The one rule for a row, the buttons of the variants and the plan line. */
export const isEstimate = (l: EstimateFields): boolean =>
  !!(
    l.substitute ||
    l.estimated ||
    l.estimatedNeed ||
    l.estimatedAll ||
    l.estimatedPieces ||
    l.converted ||
    l.unchecked ||
    l.parts?.some((p) => p.substitute)
  );

/** A price that is known: a substitute product's price is a guess and does not count as a known price (ADR 0016, A2), the same rule as "Prices known for n of m items". */
export const isKnownPrice = (l: LineView): boolean =>
  !(l.substitute || (l.parts && l.parts.length > 0 && l.parts.every((p) => p.substitute)));

/**
 * The number of a plan and its count, in one definition for the list's plan line and the top of the plan page (#647): the plan total (`PlanView.shown`, the number that ranks the
 * variants and that "spart" is made of; ADR 0016 rule 3), "ca." when an estimate is in it, how many of the items have a known price (a substitute product's price is a guess,
 * ADR 0016 A2) and how many items there are. The store sections of the list keep partial sums of their own rows; travel, other stores and the stand-ins of items without a
 * price belong to no store.
 */
export interface LineTotals {
  total: number;
  priced: number;
  open: number;
  estimated: boolean;
}

/** `items` are the planner's item numbers that count (the plan page: all of them; the list: those of the open rows shown); `loose` are rows of the list whose item the plan does not know (each is an item that is open and unpriced). */
export function lineTotals(view: PlanView, items: ReadonlySet<number>, loose = 0): LineTotals {
  const by = new Map<number, LineView>();
  for (const st of view.stores)
    if (!st.nothingToBuy) for (const l of st.lines) if (l.item !== undefined && items.has(l.item)) by.set(l.item, l);
  return {
    total: view.shown,
    priced: [...by.values()].filter(isKnownPrice).length,
    open: items.size + loose,
    // One definition of an estimate for the mark of a row and for the total: a guess from piece weights, spoons, a substitute or an unchecked match is "ca.".
    estimated: view.estimated > EPS || [...new Set(by.values())].some(isEstimate),
  };
}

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
function slotsByItem(view: Pick<PlanView, "stores">): Map<number, Slot> {
  const by = new Map<number, Slot>();
  for (const st of view.stores)
    if (!st.nothingToBuy)
      for (const line of st.lines) if (line.item !== undefined) by.set(line.item, { store: st.name, line });
  return by;
}

/**
 * The store an item without a price is bought at (#658): a stop of a full-range chain first (it sells the usual items, so a drinks store with more items does not win), then the stop
 * where the plan buys the most items, the first stop on the route when several tie; unset when the plan has no stop.
 * A store the user chose by hand for the item (`PlanView.pins`, #659) comes first, see `groupByStore`.
 */
export function mainStore(view: Pick<PlanView, "stores">): string | undefined {
  const stops = view.stores.filter((st) => !st.nothingToBuy);
  const wide = stops.filter((st) => st.fullRange);
  let best: { name: string; n: number } | undefined;
  for (const st of wide.length ? wide : stops) {
    const n = st.lines.filter((l) => l.item !== undefined).length;
    if (!best || n > best.n) best = { name: st.name, n };
  }
  return best?.name;
}

/**
 * The store an item without a price stands in, the one rule of the list and of the plan page (#718): the store the user chose for it (#659) if it is
 * a stop of the plan, else the main store (`mainStore`); unset when the plan has no stop. `item` unset: a row the plan does not know.
 */
function unpricedStore(view: Pick<PlanView, "stores" | "pins">): (item?: number) => string | undefined {
  const home = mainStore(view);
  const stops = new Set(view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name));
  return (item) => {
    const chosen = item === undefined ? undefined : view.pins[item];
    return chosen && stops.has(chosen) ? chosen : home;
  };
}

/**
 * The open rows by store of the plan. `items` says which planner item each row is part of (`rowItems` of the list the plan was made from, which may be an earlier
 * state of the list: rows checked off since are simply not given). Rows of one item share its line, the first in the order given carries the price; a row whose
 * item the plan does not price goes to the store the user chose for it (#659) or else to the main store of the plan (`mainStore`) and shows no price; a row the plan leaves out on purpose (water of a recipe) is neither listed nor counted.
 */
export function groupByStore(rows: readonly ShoppingRow[], view: PlanView, items: RowItems): ByStore {
  const slots = slotsByItem(view);
  const storeOf = unpricedStore(view);
  const taken = new Map<string, number>();
  const seen = new Set<number>();
  const placed = new Map<string, StoreItem[]>();
  const unpriced: ShoppingRow[] = [];
  const openItems = new Set<number>();
  let loose = 0;
  for (const row of rows) {
    const n = taken.get(row.raw) ?? 0;
    taken.set(row.raw, n + 1);
    const item = items.get(row.raw)?.[n];
    if (item === null) continue;
    if (item === undefined) loose++;
    else openItems.add(item);
    const slot = item === undefined ? undefined : slots.get(item);
    if (item === undefined || !slot) {
      const store = storeOf(item);
      if (store === undefined) unpriced.push(row);
      else
        placed.set(store, [
          ...(placed.get(store) ?? []),
          { row, included: false, ...(item === undefined ? {} : { item }) },
        ]);
      continue;
    }
    const included = seen.has(item);
    seen.add(item);
    placed.set(slot.store, [...(placed.get(slot.store) ?? []), { row, line: slot.line, item, included }]);
  }
  const sections = view.stores.flatMap((st) => {
    const list = placed.get(st.name);
    if (!list) return [];
    const lines = new Set(list.flatMap((i) => (i.line ? [i.line] : [])));
    const sum = [...lines].reduce((t, l) => t + l.price, 0);
    // Every line is one item; a row the plan does not know is an item of its own.
    const of = new Set(list.map((i) => i.item ?? i.row)).size;
    const money = lines.size ? { sum: cents(sum), ...sumParts([...lines], of) } : {};
    return [{ store: st.name, ...money, items: inAisleOrder(list) }];
  });
  const totals = lineTotals(view, openItems, loose);
  return { sections, unpriced, priced: totals.priced, open: totals.open, totals };
}

/**
 * The same for the store sections of the plan page, by store name: the items of a store are its lines and the items of the plan without a price that
 * stand there (`unpricedStore`), so both pages count alike.
 */
export function storeSums(view: Pick<PlanView, "stores" | "pins" | "itemNames">): Map<string, SumParts> {
  const priced = slotsByItem(view);
  const storeOf = unpricedStore(view);
  const bare = view.itemNames.flatMap((_, item) => (priced.has(item) ? [] : [storeOf(item)]));
  return new Map(
    view.stores.map((st) => [
      st.name,
      sumParts(st.lines, st.lines.length + bare.filter((name) => name === st.name).length),
    ]),
  );
}

/** The rows of one store in the order of the walk through it; the rows keep their object, so the order of the rest of the list is not touched. */
function inAisleOrder(items: StoreItem[]): StoreItem[] {
  const byRow = new Map(items.map((i) => [i.row, i]));
  return groupByAisle(items.map((i) => i.row)).flatMap((g) => g.rows.flatMap((r) => byRow.get(r) ?? []));
}

/** What the plan line at the top says, over the plan the list keeps (the snapshot, #647): the stores of that plan, its total and how many of its items have a known price. It does not shrink while rows are checked off; the plan page plans the open items fresh, so the two agree as long as nothing has been checked off since the plan was made. */
export interface PlanSummary {
  stores: string[];
  total: number;
  priced: number;
  open: number;
  /** A line the sum holds is an estimate: the line says "ca." */
  estimated: boolean;
}

export function planSummary(view: PlanView, itemCount: number): PlanSummary {
  const all = new Set(Array.from({ length: itemCount }, (_, i) => i));
  return {
    stores: view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name),
    ...lineTotals(view, all),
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
export const oldestSeen = (items: readonly StoreItem[]): string | undefined =>
  oldestSeenOf(items.flatMap((i) => (i.line ? [i.line] : [])));
