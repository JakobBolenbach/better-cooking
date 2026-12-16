// What is open on the page "Stores & prices": the one form that is open (a new store, a store, a new price, a price row) and what was
// typed in it. It lives in the App because an open form is a layer for Esc (src/ui/keyboard.ts) and typed text stops a page change
// (src/ui/pages.ts). The draft keeps what the form was opened on (`target`), so a change is written against what the user saw, and a form
// whose store or row is gone from the note stays open with its text.
import { useState } from "preact/hooks";
import type { EditReason } from "../storesEdit";
import type { PriceFields } from "../storesCells";
import type { PriceEntry, StoreInfo } from "../storesNote";

/** Why the note was or was not written; "failed": it could not be written. */
export type StoresResult = EditReason | "failed";

export interface StoreValues {
  name: string;
  place: string;
  km: string;
}
/** `lost`: the store or row the form was opened on is gone from the note; saving now adds it as a new one (the user's choice). */
export type Draft =
  | {
      kind: "store";
      target: StoreInfo | null;
      initial: StoreValues;
      values: StoreValues;
      lost?: boolean;
      /** A new store was typed and a store of that name has appeared: saving changes that store. */
      existing?: boolean;
    }
  | { kind: "price"; target: PriceEntry | null; initial: PriceFields; values: PriceFields; lost?: boolean };

/** Did the user type anything the form did not start with? */
export const isDirty = (d: Draft | null): boolean => !!d && JSON.stringify(d.initial) !== JSON.stringify(d.values);

export function useStoresUi() {
  const [form, setFormNow] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** "The note changed in the meantime", shown until the form is closed. */
  const [moved, setMoved] = useState(false);
  /** The hint on another page asked to start at "Where do you shop?": the Stores page focuses the place field once (#330). */
  const [nearFocus, setNearFocus] = useState(false);
  /** "Fix it" at a store of the plan that is not on the route: the Stores page scrolls to the row of this chain once (#660); "" for a store without a chain: the list of stops. */
  const [stopFocus, setStopFocus] = useState<string | null>(null);
  const open = (id: string, d: Draft | null) => {
    setFormNow(id);
    setDraft(d);
    setMoved(false);
  };
  /** Closes the form (null); the draft goes with it. */
  const setForm = (id: string | null) => {
    if (id === null) {
      setFormNow(null);
      setDraft(null);
      setMoved(false);
    } else setFormNow(id);
  };
  return {
    form,
    setForm,
    draft,
    setDraft,
    open,
    moved,
    setMoved,
    nearFocus,
    setNearFocus,
    stopFocus,
    setStopFocus,
    dirty: isDirty(draft),
  };
}
export type StoresUi = ReturnType<typeof useStoresUi>;
