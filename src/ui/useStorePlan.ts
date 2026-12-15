// The plan wiring of the shopping list page (#646): the plan, the sort that is really used, the rows by store, the line of the open price sheet and the product
// choices. Split from src/ui/shoppingPage.tsx; the page only draws.
import { useEffect, useMemo, useRef } from "preact/hooks";
import type { ShoppingView } from "../shoppingEdit";
import { effectiveSort } from "../shoppingSort";
import { groupByStore } from "../shoppingByStore";
import { useChoice } from "./useChoice";
import { useListPlan, type ListPlanKit } from "./useListPlan";
import type { ShoppingUi } from "./shoppingUi";

export function useStorePlan(p: {
  kit?: ListPlanKit;
  text: string;
  view: ShoppingView;
  shown: ShoppingView;
  filter: string | null;
  ui: ShoppingUi;
}) {
  const { kit, view, shown, filter, ui } = p;
  const open = useMemo(() => view.groups.flatMap((g) => g.rows), [view]);
  const plan = useListPlan(kit, p.text, open);
  const sort = effectiveSort(ui.sort, !!plan);
  const byStore = useMemo(
    () =>
      plan && sort === "store"
        ? groupByStore(
            shown.groups.flatMap((g) => g.rows),
            plan.view,
            plan.items,
          )
        : null,
    [plan, sort, shown, filter],
  );
  const choice = useChoice(kit?.onEdit);
  const ref = ui.sheet;
  const sheet = useMemo(() => {
    const st = plan?.view.stores.find((s) => s.name === ref?.store);
    const line = st?.lines.find((l) => l.item === ref?.item);
    return st && line ? { store: st.name, line } : null;
  }, [plan, ref]);
  // The sheet is about the plan it was opened from: a new plan (sync, a refresh, a changed list) numbers its items anew, so the sheet closes.
  const planId = useRef(plan?.id);
  useEffect(() => {
    if (planId.current !== plan?.id && ui.sheet) ui.setSheet(null);
    planId.current = plan?.id;
  }, [plan?.id]);
  // A plan that is worked out again without the line (a choice was written, the list changed) takes the sheet with it.
  useEffect(() => {
    if (ref && !sheet) ui.setSheet(null);
  }, [ref, sheet]);
  return { plan, sort, byStore, sheet, ...choice };
}
