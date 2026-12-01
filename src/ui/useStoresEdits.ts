// What the page "Stores & prices" does with its forms: save or remove a store or a price row, one change at a time. A change is written
// against what the form was opened on (src/ui/storesDraft.ts); only a write that happened is announced, a note that moved on keeps the form
// with its text and says so, a failed write keeps it too. After a change the focus goes back to where the user was.
import type { RefObject } from "preact";
import { useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { StoresEdit } from "../storesEdit";
import type { PriceEntry, StoreInfo } from "../storesNote";
import { entryId } from "../storesView";
import { storeEditOf } from "./storesDraft";
import type { StoresResult, StoresUi } from "./storesUi";

/** Runs one change at a time (a second call while one runs does nothing); the outcome decides what the form and the page do. */
function useRunner(o: {
  ui: StoresUi;
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  root: RefObject<HTMLElement>;
}) {
  const { ui } = o;
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const focus = (selector: string) =>
    window.setTimeout(() => o.root.current?.querySelector<HTMLElement>(selector)?.focus(), 0);

  /** `say` is announced only when the note was written; `back` is where the focus goes after the form is closed. */
  const run = async (edit: StoresEdit | null, say: string, back: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const r = edit ? await o.onEdit(edit) : "noop";
      if (r === "failed") return;
      if (r === "notFound" || r === "clash") {
        ui.setMoved(true);
        return;
      }
      ui.setForm(null);
      setSaid(r === "written" ? say : "");
      focus(back);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  return { said, busy, run };
}

const formOf = (s: StoreInfo | null) => (s ? `[data-form="store:${s.id}"]` : '[data-add="store"]');
const priceForm = (e: PriceEntry | null) => (e ? `[data-form="price:${entryId(e)}"]` : '[data-add="price"]');

export function useStoresEdits(o: {
  ui: StoresUi;
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  root: RefObject<HTMLElement>;
}) {
  const { said, busy, run } = useRunner(o);
  const d = o.ui.draft;
  return {
    said,
    busy,
    saveStore: () => {
      if (d?.kind !== "store") return;
      const name = d.values.name.trim();
      void run(storeEditOf(d.target, d.values), tr("storesAnnounceSaved", { name }), formOf(d.target));
    },
    removeStore: () => {
      if (d?.kind !== "store" || !d.target) return;
      const name = d.target.name;
      void run({ kind: "removeStore", name }, tr("storesAnnounceRemoved", { name }), formOf(null));
    },
    savePrice: () => {
      if (d?.kind !== "price") return;
      const edit: StoresEdit = d.target
        ? { kind: "editPrice", raw: d.target.raw, nth: d.target.nth, fields: d.values }
        : { kind: "addPrice", fields: d.values };
      void run(edit, tr("storesAnnouncePrice", { name: d.values.item }), priceForm(d.target));
    },
    removePrice: () => {
      if (d?.kind !== "price" || !d.target) return;
      const { raw, nth } = d.target;
      const name = d.target.fields.item;
      void run({ kind: "removePrice", raw, nth }, tr("storesAnnouncePriceRemoved", { name }), priceForm(null));
    },
  };
}
