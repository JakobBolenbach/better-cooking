// The line a price sheet is about (#646, #647), for the shopping list by store and the page "Shopping plan": the sheet holds the store and the planner item, and the line is
// looked up in the plan shown, so the sheet follows a plan that is worked out again. It closes when that plan is replaced (a sync, a changed list or choice, new numbers for the
// items) and when the line is gone from it. One hook for both pages, so they close it alike.
import { useEffect, useMemo, useRef } from "preact/hooks";
import type { LineView, PlanView } from "../shopPlanView";
import type { PriceSheetRef } from "./shoppingUi";

export function useSheetLine(
  view: PlanView | null | undefined,
  ref: PriceSheetRef | null,
  set: ((ref: PriceSheetRef | null) => void) | undefined,
): { store: string; line: LineView } | null {
  const found = useMemo(() => {
    const st = view?.stores.find((s) => s.name === ref?.store);
    const line = st?.lines.find((l) => l.item === ref?.item);
    return st && line ? { store: st.name, line } : null;
  }, [view, ref]);
  const planned = useRef(view);
  useEffect(() => {
    if (planned.current !== view && ref) set?.(null);
    planned.current = view;
  }, [view]);
  useEffect(() => {
    if (ref && !found) set?.(null);
  }, [ref, found]);
  return found;
}
