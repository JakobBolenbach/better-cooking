// The recipe filter of the shopping list page (#248): which recipe is filtered and the view as shown. The choice lives in
// the shopping UI state (per session); a recipe that has no line left, and leaving the page, end it.
import { useEffect, useMemo } from "preact/hooks";
import type { ShoppingView } from "../shoppingEdit";
import { activeFilter, filterView } from "../shoppingFilter";
import type { ShoppingUi } from "./shoppingUi";

export function useRecipeFilter(view: ShoppingView, ui: ShoppingUi) {
  const filter = activeFilter(view, ui.filter);
  const shown = useMemo(() => filterView(view, filter), [view, filter]);
  useEffect(() => {
    if (ui.filter !== null && filter === null) ui.setFilter(null);
  }, [ui.filter, filter]);
  // Leaving the page ends the filter; the page starts with the whole list.
  useEffect(() => () => ui.setFilter(null), []);
  return { filter, shown };
}
