// What is open on the shopping list page: the question about a recipe and the details of an item. It lives in the App
// because both are layers for Esc (src/ui/keyboard.ts). Also whether the list is shown by category, kept per device.
import { useState } from "preact/hooks";
import type { LocalStore } from "../localStore";

/** The remembered switch: only an explicit "on" counts, anything else (nothing stored, a broken value) is off. */
export const readAisleSwitch = (store?: LocalStore): boolean => {
  try {
    return store?.load() === true;
  } catch {
    return false;
  }
};

export function useShoppingUi(aisleStore?: LocalStore) {
  const [ask, setAsk] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  // Show only the lines of this recipe (#248); for this session, not remembered.
  const [filter, setFilter] = useState<string | null>(null);
  const [byAisle, setByAisleOn] = useState(() => readAisleSwitch(aisleStore));
  const setByAisle = (on: boolean) => {
    setByAisleOn(on);
    try {
      aisleStore?.save(on);
    } catch {
      // Not remembered; the switch still works for this session.
    }
  };
  return {
    ask,
    setAsk,
    openRow,
    setOpenRow,
    filter,
    setFilter,
    byAisle,
    setByAisle,
  };
}
export type ShoppingUi = ReturnType<typeof useShoppingUi>;
