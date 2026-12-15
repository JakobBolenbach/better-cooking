// The plan wiring of the shopping list page (#646): the plan, the sort that is really used, the rows by store, the line of the open price sheet and the product
// choices. Split from src/ui/shoppingPage.tsx; the page only draws.
import { useMemo } from "preact/hooks";
import type { ShoppingView } from "../shoppingEdit";
import { effectiveSort } from "../shoppingSort";
import { groupByStore } from "../shoppingByStore";
import { useChoice } from "./useChoice";
import { useSheetLine } from "./useSheetLine";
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
  const sheet = useSheetLine(plan?.view, ui.sheet, ui.setSheet, plan?.numbering ?? "");
  return { plan, sort, byStore, sheet, ...choice };
}
