// The page "Stores & prices" (issue #238, ADR 0012): the stores of the Stores note (name, place, distance) and the price book as a list
// grouped by item. The note stays the storage; every change goes through src/storesEdit.ts. Part of the UI from src/ui/App.tsx (Preact).
import { useMemo, useRef, useState } from "preact/hooks";
import { todayIso } from "../parse";
import type { PriceFields } from "../storesCells";
import type { StoresEdit } from "../storesEdit";
import { parseStoresNote, storeId, type PriceEntry, type StoreInfo } from "../storesNote";
import { blankPrice, entryId, groupPrices } from "../storesView";
import { language, locale, tr } from "../i18n";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { PriceForm, StoreForm, type StoreValues } from "./storesForms";
import { PriceGroups, StoreRows } from "./storesRows";
import type { StoresUi } from "./storesUi";

export function StoresPage(p: {
  /** Text of the Stores note ("" without a note). */
  text: string;
  /** "failed": the note could not be written. */
  onEdit: (edit: StoresEdit) => Promise<"changed" | "same" | "failed">;
  ui: StoresUi;
  onOpenNote: () => void;
  onBack: () => void;
}) {
  const note = useMemo(() => parseStoresNote(p.text), [p.text]);
  const groups = useMemo(() => groupPrices(note.prices, locale()), [note, language()]);
  const [said, setSaid] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const { form, setForm } = p.ui;
  const focus = (selector: string) =>
    window.setTimeout(() => root.current?.querySelector<HTMLElement>(selector)?.focus(), 0);
  const run = async (edit: StoresEdit, say: string, back: string) => {
    // A failed write keeps the form with what was typed (the host says why); anything else closes it.
    if ((await p.onEdit(edit)) === "failed") return;
    setForm(null);
    setSaid(say);
    focus(back);
  };
  const countOf = (s: StoreInfo) => note.prices.filter((x) => storeId(x.fields.store) === s.id).length;
  const saveStore = (s: StoreInfo | undefined, v: StoreValues) =>
    void run(
      { kind: "saveStore", ...v, was: s?.name },
      tr("storesAnnounceSaved", { name: v.name }),
      s ? `[data-form="store:${s.id}"]` : '[data-add="store"]',
    );
  const savePrice = (e: PriceEntry | undefined, f: PriceFields) =>
    void run(
      e ? { kind: "editPrice", raw: e.raw, nth: e.nth, fields: f } : { kind: "addPrice", fields: f },
      tr("storesAnnouncePrice", { name: f.item }),
      e ? `[data-form="price:${entryId(e)}"]` : '[data-add="price"]',
    );
  return (
    <div class="rz-uebersicht rz-la" ref={root}>
      <PageTitle
        title={tr("storesPageTitle")}
        note={{ label: tr("storesOpenNote"), onOpen: p.onOpenNote }}
        onBack={p.onBack}
        backAlways
      />
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {said}
      </div>
      <section aria-labelledby="rz-la-laeden">
        <h2 id="rz-la-laeden" class="rz-setup-unter">
          {tr("storesHeading")}
        </h2>
        {!note.stores.length && form !== "store:new" && <p class="rz-ue-info">{tr("storesEmpty")}</p>}
        <StoreRows
          stores={note.stores}
          ui={p.ui}
          count={countOf}
          onSave={saveStore}
          onRemove={(s) =>
            void run(
              { kind: "removeStore", name: s.name },
              tr("storesAnnounceRemoved", { name: s.name }),
              '[data-add="store"]',
            )
          }
        />
        {form === "store:new" ? (
          <StoreForm
            stores={note.stores}
            prices={0}
            onSave={(v) => saveStore(undefined, v)}
            onCancel={() => setForm(null)}
          />
        ) : (
          <button type="button" class="rz-knopf rz-knopf-klein" data-add="store" onClick={() => setForm("store:new")}>
            <Icon n="plus" large={15} /> {tr("storesAdd")}
          </button>
        )}
      </section>
      <section aria-labelledby="rz-la-preise">
        <h2 id="rz-la-preise" class="rz-setup-unter">
          {tr("pricesHeading")}
        </h2>
        {!groups.length && form !== "price:new" && <p class="rz-ue-info">{tr("pricesEmpty")}</p>}
        <PriceGroups
          groups={groups}
          stores={note.stores}
          ui={p.ui}
          onSave={savePrice}
          onRemove={(e) =>
            void run(
              { kind: "removePrice", raw: e.raw, nth: e.nth },
              tr("storesAnnouncePriceRemoved", { name: e.fields.item }),
              '[data-add="price"]',
            )
          }
        />
        {form === "price:new" ? (
          <PriceForm
            initial={blankPrice("", todayIso())}
            stores={note.stores}
            onSave={(f) => savePrice(undefined, f)}
            onCancel={() => setForm(null)}
          />
        ) : (
          <button type="button" class="rz-knopf rz-knopf-klein" data-add="price" onClick={() => setForm("price:new")}>
            <Icon n="plus" large={15} /> {tr("priceAdd")}
          </button>
        )}
      </section>
    </div>
  );
}
