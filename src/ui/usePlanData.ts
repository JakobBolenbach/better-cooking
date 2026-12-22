// The plan of the page "Shopping plan" and what comes from it (ADR 0012 D8, D1 as amended 14.12.2026, #628): the input without the summary of the sources, the plan the user
// sees (their mode, ticked stores and number of stores), the stops that plan visits per chain (what a fetch from the page asks), and then the summary of the sources, which
// asks the fetch targets with those stops. One plan, computed once: the fetch bar, the summary and the plan agree.
import { useMemo } from "preact/hooks";
import type { ReferenceFlags } from "../shopPlanMissing";
import { planSearches } from "../shopPlanChoice";
import { planInput, type PlanInput } from "../shopPlanItems";
import { planEmpty, planView, type PlanEmpty } from "../shopPlanView";
import type { ShopSettings } from "../shopPrices";
import { visitedFrom } from "../visitedMarkets";
import type { PlanMode } from "./shopPlanUi";

export interface PlanData {
  input: PlanInput;
  chosen: string[];
  empty: PlanEmpty | null;
  view: ReturnType<typeof planView>;
  /** The stop ids the shown plan visits by chain id; undefined without a plan (nothing ticked, no items): a fetch then works the default plan out. */
  visited: Record<string, string> | undefined;
}

export function usePlanData(k: {
  shopping: string;
  stores: string;
  catalogs: Record<string, string>;
  searchRecord?: unknown;
  today: string;
  settings: ShopSettings;
  mode: PlanMode;
  picked: string[] | null;
  storeCount: number | undefined;
  reference: ReferenceFlags;
  /** The shopping list asks for the plan only: no second reading of the notes for the summary of the sources (`input` is then the base). */
  lean?: boolean;
}): PlanData {
  const { shopping, stores, catalogs, today, settings, mode, picked, storeCount, reference } = k;
  const record = JSON.stringify(k.searchRecord ?? null);
  const notes = { catalogs, today, includeAppOnly: settings.includeAppOnly, searchRecord: k.searchRecord };
  const base = useMemo(
    () => planInput(shopping, stores, { ...notes, withoutSources: true }),
    [shopping, stores, catalogs, today, settings.includeAppOnly, record],
  );
  const ids = base.stores.map((s) => s.id);
  // Until the user ticks, every store is used; a store that is gone from the note is dropped.
  const chosen = (picked ?? ids).filter((id) => ids.includes(id));
  const empty = planEmpty(base);
  const none = mode === "chosen" && chosen.length === 0;
  const req = { today, mode, chosen, settings, reference, ...(storeCount ? { storeCount } : {}) };
  // The search does not depend on the variant shown: a tap on a variant picks another plan of the same search. With a choice by hand the page also needs the plan without the choices, to say
  // which stores they alone bring in (#690): one more search on the same budget of evaluations. The shopping list (`lean`) shows no head, so it skips it.
  const key = JSON.stringify([settings, today, mode, chosen, reference]);
  const searches = useMemo(() => (empty || none ? null : planSearches(base, req, !k.lean)), [base, key, k.lean]);
  const plans = useMemo(() => (searches ? searches(storeCount) : null), [searches, storeCount]);
  const result = plans?.result ?? null;
  const without = plans?.without;
  const cut = plans?.cut;
  // Held by content, so a tick or a tap on a variant that visits the same stops does not read the notes again.
  const found = result ? visitedFrom(result.best) : undefined;
  const visitedKey = JSON.stringify(found ?? null);
  const visited = useMemo(() => found, [visitedKey]);
  // The summary asks which markets a run asks, which depends on the stops the plan visits: a second reading of the notes, only when those change.
  const input = useMemo(() => {
    if (k.lean) return base;
    const { sources } = planInput(shopping, stores, { ...notes, visited });
    return sources ? { ...base, sources } : base;
  }, [base, visited, k.lean]);
  const view = useMemo(
    () =>
      result ? planView(result, input, { ...req, ...(without ? { without } : {}), ...(cut ? { cut } : {}) }) : null,
    [result, input, without, cut],
  );
  return { input, chosen, empty, view, visited };
}
