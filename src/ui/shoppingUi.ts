// What is open on the shopping list page: the question about a recipe, the details of an item and the price sheet. It lives in the App
// because they are layers for Esc (src/ui/keyboard.ts). Also how the list is sorted (category, by store, A to Z, Z to A), kept per device.
import { useState } from "preact/hooks";
import type { LocalStore } from "../localStore";
import { parseShoppingSort, type ShoppingSort } from "../shoppingSort";

/** The remembered sort: category unless a known mode is stored (the old on/off switch and broken values read as category). */
export const readShoppingSort = (store?: LocalStore): ShoppingSort => {
  try {
    return parseShoppingSort(store?.load());
  } catch {
    return "aisle";
  }
};

/** The plan line a sheet is about. */
export interface PriceSheetRef {
  store: string;
  /** The place of the planner item (`LineView.item`). */
  item: number;
  /** The item has no line in the plan (no price): the sheet only offers "Buy at" (#659). */
  unpriced?: true;
}

export function useShoppingUi(aisleStore?: LocalStore) {
  const [ask, setAsk] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  // The price sheet of the list by store (#646): the store and the planner item of the line, so the sheet follows the plan when it is worked out again.
  const [sheet, setSheet] = useState<PriceSheetRef | null>(null);
  // Show only the lines of this recipe (#248); for this session, not remembered.
  const [filter, setFilter] = useState<string | null>(null);
  const [sort, setSortNow] = useState(() => readShoppingSort(aisleStore));
  const setSort = (next: ShoppingSort) => {
    setSortNow(next);
    try {
      aisleStore?.save(next);
    } catch {
      // Not remembered; the choice still works for this session.
    }
  };
  return {
    ask,
    setAsk,
    openRow,
    setOpenRow,
    sheet,
    setSheet,
    filter,
    setFilter,
    sort,
    setSort,
  };
}
export type ShoppingUi = ReturnType<typeof useShoppingUi>;
