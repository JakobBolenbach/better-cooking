// What the page "Shopping plan" remembers while the app is open (#238): the kind of plan and the stores ticked, so a trip to
// "Stores & prices" and back keeps them. Held by the App like the state of the other pages.
import { useState } from "preact/hooks";

export type PlanMode = "atMost" | "chosen";

export interface ShopPlanUi {
  mode: PlanMode;
  setMode: (m: PlanMode) => void;
  /** Ids of the ticked stores; null until the user ticks: then every store is used. */
  picked: string[] | null;
  setPicked: (ids: string[]) => void;
}

export function useShopPlanUi(): ShopPlanUi {
  const [mode, setMode] = useState<PlanMode>("atMost");
  const [picked, setPicked] = useState<string[] | null>(null);
  return { mode, setMode, picked, setPicked };
}
