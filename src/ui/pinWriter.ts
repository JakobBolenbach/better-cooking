// The store of an item chosen by hand on the plan page and on the shopping list (#659): a tap on a store writes the pin to the Stores note, "Automatic" takes it back. The page only
// writes through the edit it is given (the Stores note's service). Part of the UI (Preact).
import type { StoresEdit } from "../storesEdit";

/** Chooses the store an item is bought at, or with no store ("Automatic") takes the choice back; `was` is the store the page saw. Unset where the page cannot write. */
export type Pin = ((item: string, store: string | null, was?: string) => void) | undefined;

export function pinWriter(onEdit: ((edit: StoresEdit) => Promise<unknown>) | undefined): Pin {
  return (
    onEdit &&
    ((item, store, was) => {
      if (store) void onEdit({ kind: "pin", edit: { kind: "set", item, store } });
      else if (was) void onEdit({ kind: "pin", edit: { kind: "remove", item, store: was } });
    })
  );
}

/** Takes several choices back, one write after the other (each write reads the note anew, so they must not overlap). Unset where the page cannot write. */
export function unpinWriter(
  onEdit: ((edit: StoresEdit) => Promise<unknown>) | undefined,
): ((choices: readonly { item: string; store: string }[]) => void) | undefined {
  return (
    onEdit &&
    ((choices) => {
      void choices.reduce<Promise<unknown>>(
        (done, c) => done.then(() => onEdit({ kind: "pin", edit: { kind: "remove", item: c.item, store: c.store } })),
        Promise.resolve(),
      );
    })
  );
}
