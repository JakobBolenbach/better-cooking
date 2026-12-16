// The line a price sheet is about (#646, #647), for the shopping list by store and the page "Shopping plan": the sheet holds the store and the planner item, and the line is
// looked up in the plan shown, so the sheet follows a plan that is worked out again. It closes when the items are numbered anew (a changed list, a new plan of the list) and when the line is gone from the plan (an item without a price has no line, #659: it closes when the plan does not know the item any more). One hook for both pages, so they close it alike.
import { useEffect, useMemo, useRef } from "preact/hooks";
import type { LineView, PlanView } from "../shopPlanView";
import type { PriceSheetRef } from "./shoppingUi";

export function useSheetLine(
  view: PlanView | null | undefined,
  ref: PriceSheetRef | null,
  set: ((ref: PriceSheetRef | null) => void) | undefined,
  /** What the item numbers come from (the list's open lines, or the id of the plan the list keeps): when it changes the sheet is about another item. A plan that is worked out again from the same list (a price note written) keeps it. */
  key: string | number,
): { store: string; item: number; line?: LineView } | null {
  // The key is compared while drawing: with the items numbered anew the sheet shows nothing at once (no frame with another item), and the effect below closes it.
  const numbered = useRef(key);
  const current = numbered.current === key;
  const found = useMemo(() => {
    if (!current || !ref) return null;
    // An item without a price has no line: the sheet is about the item, which the plan must still know.
    if (ref.unpriced)
      return view && view.itemNames[ref.item] !== undefined ? { store: ref.store, item: ref.item } : null;
    const st = view?.stores.find((s) => s.name === ref.store);
    const line = st?.lines.find((l) => l.item === ref.item);
    return st && line ? { store: st.name, item: ref.item, line } : null;
  }, [view, ref, current]);
  useEffect(() => {
    if (!current && ref) set?.(null);
    numbered.current = key;
  }, [key]);
  useEffect(() => {
    if (ref && !found) set?.(null);
  }, [ref, found]);
  return found;
}
