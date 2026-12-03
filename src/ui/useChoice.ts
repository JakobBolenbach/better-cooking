// The product choices of the plan page: "Not this product", "Always this one" and taking the last "no" back. The page only writes through the edit it is given
// (the Stores note's service); it holds the one choice the last tap rejected so that a mis-tap can be undone. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { useState } from "preact/hooks";
import type { StoresEdit } from "../storesEdit";
import type { OnChoice, PlanChoice } from "./shopPlanParts";

export interface ChoiceUse {
  /** The product a tap on "Not this product" just rejected, so the tap can be taken back (a mis-tap needs no trip into the note). */
  rejected: PlanChoice | null;
  undo: () => void;
  /** Unset where the page cannot write. */
  choose: OnChoice | undefined;
}

export function useChoice(onEdit: ((edit: StoresEdit) => Promise<unknown>) | undefined): ChoiceUse {
  const [rejected, setRejected] = useState<PlanChoice | null>(null);
  const write = (c: PlanChoice, what: "no" | "yes" | "undo") =>
    onEdit?.({
      kind: "choice",
      edit:
        what === "undo"
          ? { kind: "remove", item: c.item, store: c.store, product: c.product }
          : { kind: "set", item: c.item, store: c.store, product: c.product, choice: what },
    });
  return {
    rejected,
    undo: () => {
      if (!rejected) return;
      setRejected(null);
      void write(rejected, "undo");
    },
    choose:
      onEdit &&
      ((c, what) => {
        setRejected(what === "no" ? c : null);
        void write(c, what);
      }),
  };
}
