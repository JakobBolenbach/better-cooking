// What the page "Shopping plan" remembers while the app is open (#238): the kind of plan and the stores ticked, so a trip to
// "Stores & prices" and back keeps them. Held by the App like the state of the other pages. The number of stores of the variant the
// user chose (ADR 0016) is kept per device, like the sort of the shopping list.
import { useState } from "preact/hooks";
import type { LocalStore } from "../localStore";
import { parseStoreCount } from "../shopVariants";

export type PlanMode = "atMost" | "chosen";

export interface ShopPlanUi {
  mode: PlanMode;
  setMode: (m: PlanMode) => void;
  /** Ids of the ticked stores; null until the user ticks: then every store is used. */
  picked: string[] | null;
  setPicked: (ids: string[]) => void;
  /** The number of stores of the chosen variant; undefined until the user taps one (and nothing is remembered on this device): the best one is shown. */
  storeCount: number | undefined;
  setStoreCount: (n: number) => void;
  /** Forgets the number of stores of a variant, here and on this device (the maximum changed: the best plan is shown again, #675). */
  clearStoreCount: () => void;
}

/** The remembered number of stores of this device; nothing when it is missing, damaged or the storage fails. */
export const readStoreCount = (store?: LocalStore): number | undefined => {
  try {
    return parseStoreCount(store?.load());
  } catch {
    return undefined;
  }
};

export function useShopPlanUi(storeCountStore?: LocalStore): ShopPlanUi {
  const [mode, setMode] = useState<PlanMode>("atMost");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [storeCount, setStoreCountNow] = useState(() => readStoreCount(storeCountStore));
  const setStoreCount = (n: number) => {
    setStoreCountNow(n);
    try {
      storeCountStore?.save(String(n));
    } catch {
      // Not remembered; the choice still works for this session.
    }
  };
  const clearStoreCount = () => {
    setStoreCountNow(undefined);
    try {
      storeCountStore?.save("");
    } catch {
      // Not forgotten on the device; the page shows the best plan all the same.
    }
  };
  return { mode, setMode, picked, setPicked, storeCount, setStoreCount, clearStoreCount };
}
