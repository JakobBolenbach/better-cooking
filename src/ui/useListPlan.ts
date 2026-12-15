// The plan behind the shopping list (#646): the same plan the page "Shopping plan" shows, from the stored notes only. It uses the plan page's state (mode, ticks,
// number of stores) and `usePlanData`, so both pages agree. It reads and never fetches: nothing here touches `PricesApi.auto` or a fetch (ADR 0012 "When"), a
// fetch starts only at the tap on "Plan" or in the bar of the plan page. Without the Stores note, or when the price comparison is off, there is nothing to work out.
import { useMemo } from "preact/hooks";
import { todayIso } from "../parse";
import type { StoresEdit } from "../storesEdit";
import type { PricesApi } from "../fetchProgress";
import type { Settings } from "../settings";
import { nothingPriced, type PlanView } from "../shopPlanView";
import { resolveSettings } from "../shopPrices";
import { shopSettingsOf } from "../shopPlanItems";
import { groupByStore, planSummary, type ByStore, type PlanSummary } from "../shoppingByStore";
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
  /** Writes a product choice to the Stores note, the way the plan page does (`useChoice`). */
  onEdit?: (edit: StoresEdit) => Promise<unknown>;
}

export interface ListPlan {
  view: PlanView;
  /** All open rows of the list in the plan (for the summary line; the page filters for its own sections). */
  all: ByStore;
  summary: PlanSummary;
}

const NONE: Record<string, string> = {};

/** The plan to show on the list, or null when no plan can be shown (no kit, no Stores note, nothing to plan, nothing priced). */
export function useListPlan(
  kit: ListPlanKit | undefined,
  shopping: string,
  open: readonly ShoppingRow[],
): ListPlan | null {
  const on = !!kit?.stores?.trim() && open.length > 0;
  const today = todayIso();
  const k = kit;
  const { empty, view } = usePlanData({
    shopping: on ? shopping : "",
    stores: on && k ? k.stores : "",
    catalogs: k?.catalogs ?? NONE,
    searchRecord: k?.searchRecord,
    today,
    settings: k ? shopSettingsOf(k.settings) : resolveSettings(),
    mode: k?.ui.mode ?? "atMost",
    picked: k?.ui.picked ?? null,
    storeCount: k?.ui.storeCount,
    reference: k ? referenceFlags({ ...k, today }) : { on: false, declined: false },
  });
  return useMemo(() => {
    if (!on || empty || !view || nothingPriced(view)) return null;
    const all = groupByStore(open, view);
    const summary = planSummary(view, all);
    // A plan that buys nothing at a store (reference prices only) has no store to list.
    return summary.stores.length === 0 ? null : { view, all, summary };
  }, [on, empty, view, open]);
}
