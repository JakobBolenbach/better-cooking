// The plan behind the shopping list (#646): the same plan the page "Shopping plan" shows, from the stored notes only. It uses the plan page's state (mode, ticks,
// number of stores) and `usePlanData` (lean: no second reading of the notes), so both pages agree. It reads and never fetches: nothing here touches `PricesApi.auto` or a
// fetch (ADR 0012 "When"), a fetch starts only at the tap on "Plan" or the plan line, or in the bar of the plan page. While the user checks rows off the plan is kept
// (src/listPlanSnapshot.ts) instead of being worked out again. Without the Stores note, or when the price comparison is off, there is nothing to work out.
import { useMemo, useRef } from "preact/hooks";
import { todayIso } from "../parse";
import type { PricesApi } from "../fetchProgress";
import type { Settings } from "../settings";
import type { StoresEdit } from "../storesEdit";
import { nothingPriced, type PlanView } from "../shopPlanView";
import { listItems, shopSettingsOf } from "../shopPlanItems";
import { resolveSettings } from "../shopPrices";
import { reuseTexts } from "../reuseTexts";
import { snapshotOf, stillValid, type PlanSnapshot } from "../listPlanSnapshot";
import { groupByStore, planSummary, rowItems, type ByStore, type PlanSummary, type RowItems } from "../shoppingByStore";
import type { ShoppingRow } from "../shoppingEdit";
import type { ShopPlanUi } from "./shopPlanUi";
import { usePlanData } from "./usePlanData";
import { referenceFlags } from "./useSourcesNote";

/** What the list page needs from the host to show the plan: set only while the price comparison is on (ADR 0020). */
export interface ListPlanKit {
  /** Text of the Stores note. */
  stores: string;
  catalogs?: Record<string, string>;
  searchRecord?: unknown;
  settings: Settings;
  /** The plan page's state, shared. */
  ui: ShopPlanUi;
  /** Only asked whether the reference prices were declined on this device (a read); the list never calls `auto` or a fetch. */
  prices?: PricesApi;
  /** Writes the store of an item chosen by hand to the Stores note, the way the plan page does (`pinWriter`). */
  onEdit?: (edit: StoresEdit) => Promise<unknown>;
}

export interface ListPlan {
  /** Counts the plans made: the sheet of a price is about one of them and closes when it is replaced (the item numbers change). */
  id: number;
  /** The open lines the plan was made from: what its item numbers come from (the price sheet is about an item of this text). */
  numbering: string;
  view: PlanView;
  /** Which planner item each open row of the plan's list is part of. */
  items: RowItems;
  /** All open rows of the list in the plan (for the summary line; the page filters for its own sections). */
  all: ByStore;
  summary: PlanSummary;
}

const NONE: Record<string, string> = {};

/** Everything but the list that the plan depends on: when one of these changes the kept plan is dropped. */
function inputsKey(k: ListPlanKit, today: string): string {
  const { mode, picked, storeCount } = k.ui;
  return JSON.stringify([
    k.stores,
    shopSettingsOf(k.settings),
    today,
    mode,
    picked,
    storeCount ?? null,
    k.searchRecord ?? null,
  ]);
}

/** The plan to show on the list, or null when no plan can be shown (no kit, no Stores note, nothing to plan, nothing priced). */
export function useListPlan(kit: ListPlanKit | undefined, text: string, open: readonly ShoppingRow[]): ListPlan | null {
  const today = todayIso();
  const list = useMemo(() => listItems(text), [text]);
  const on = !!kit?.stores?.trim() && list.lines.length > 0;
  const kept = useRef<{ key: string; catalogs: Record<string, string>; snap: PlanSnapshot; id: number } | null>(null);
  const made = useRef(0);
  if (!on || !kit) kept.current = null;
  else {
    const key = inputsKey(kit, today);
    const k = kept.current;
    const now = kit.catalogs ?? NONE;
    // The same texts in a new object (every read of the notes makes one) are the same notes: the kept object stays, so the plan's memos hold too.
    const catalogs = k ? reuseTexts(k.catalogs, now) : now;
    if (!k || k.key !== key || catalogs !== k.catalogs || !stillValid(k.snap, list))
      kept.current = { key, catalogs: now, snap: snapshotOf(list), id: ++made.current };
  }
  const snap = kept.current?.snap;
  const id = kept.current?.id ?? 0;
  const k = kit;
  const { empty, view } = usePlanData({
    shopping: snap?.text ?? "",
    stores: snap && k ? k.stores : "",
    catalogs: kept.current?.catalogs ?? NONE,
    searchRecord: k?.searchRecord,
    today,
    settings: k ? shopSettingsOf(k.settings) : resolveSettings(),
    mode: k?.ui.mode ?? "atMost",
    picked: k?.ui.picked ?? null,
    storeCount: k?.ui.storeCount,
    reference: k ? referenceFlags({ ...k, today }) : { on: false, declined: false },
    lean: true,
  });
  const items = useMemo(() => (snap ? rowItems(snap.list) : null), [snap]);
  return useMemo(() => {
    if (!snap || !items || empty || !view || nothingPriced(view)) return null;
    const all = groupByStore(open, view, items);
    // Nothing to show for these rows (everything priced is checked off); a plan of reference prices alone has no store and is shown (#732).
    if (all.sections.length === 0 && all.noStore.sum === undefined) return null;
    // The plan line describes the plan the list keeps (its stores, total and items), so it stays while rows are checked off.
    const summary = planSummary(view, snap.list.items.length);
    return { id, numbering: snap.text, view, items, all, summary };
  }, [snap, id, items, empty, view, open]);
}
