// The page "Stores & prices" (issue #238, ADR 0012): the stores of the Stores note (name, place, distance) and the price book as a list
// grouped by item. The note stays the storage; every change goes through src/storesEdit.ts. Part of the UI from src/ui/App.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useMemo, useRef } from "preact/hooks";
import { todayIso } from "../parse";
import type { StoresEdit } from "../storesEdit";
import { parseStoresNote, type PriceEntry, type StoreInfo, type StoresNote } from "../storesNote";
import { blankPrice, entryId, groupPrices } from "../storesView";
import { language, locale, tr } from "../i18n";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { PriceForm, StoreForm } from "./storesForms";
import { startValues } from "./storesDraft";
import { PriceGroups, StoreRows } from "./storesRows";
import type { StoresResult, StoresUi } from "./storesUi";
import { useStoresEdits } from "./useStoresEdits";

/** The form that is open, drawn where its row is; a form whose store or row is gone from the note is drawn below the list. */
function formsFor(p: { note: StoresNote; ui: StoresUi; edits: ReturnType<typeof useStoresEdits> }) {
  const { ui, edits, note } = p;
  const d = ui.draft;
  const close = () => ui.setForm(null);
  const prices = (s: StoreInfo | null) => (s ? note.prices.filter((x) => x.row?.store === s.id).length : 0);
  return {
    store: () =>
      d?.kind === "store" && (
        <StoreForm
          values={d.values}
          onChange={(values) => ui.setDraft({ ...d, values })}
          target={d.target}
          stores={note.stores}
          prices={prices(d.target)}
          busy={edits.busy}
          onSave={edits.saveStore}
          onCancel={close}
          onRemove={d.target ? edits.removeStore : undefined}
        />
      ),
    price: () =>
      d?.kind === "price" && (
        <PriceForm
          fields={d.values}
          onChange={(values) => ui.setDraft({ ...d, values })}
          stores={note.stores}
          busy={edits.busy}
          onSave={edits.savePrice}
          onCancel={close}
          onRemove={d.target ? edits.removePrice : undefined}
        />
      ),
  };
}

export function StoresPage(p: {
  /** Text of the Stores note ("" without a note). */
  text: string;
  /** Why the note was or was not written. */
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  ui: StoresUi;
  onOpenNote: () => void;
  onBack: () => void;
  /** A notice about two notes for the Stores note, shown under the title. */
  conflict?: ComponentChildren;
}) {
  const note = useMemo(() => parseStoresNote(p.text), [p.text]);
  const today = todayIso();
  const groups = useMemo(() => groupPrices(note.prices, today, locale()), [note, today, language()]);
  const root = useRef<HTMLDivElement>(null);
  const { ui } = p;
  const edits = useStoresEdits({ ui, onEdit: p.onEdit, root });
  const forms = formsFor({ note, ui, edits });
  const d = ui.draft;
  const storeGone = d?.kind === "store" && !!d.target && !note.stores.some((s) => s.id === d.target!.id);
  const priceGone = d?.kind === "price" && !!d.target && !note.prices.some((e) => entryId(e) === entryId(d.target!));
  const openStore = (s: StoreInfo | null) => {
    const values = startValues(s);
    ui.open(s ? `store:${s.id}` : "store:new", { kind: "store", target: s, initial: values, values });
  };
  const openPrice = (e: PriceEntry | null) => {
    const values = e?.fields ?? blankPrice("", today);
    ui.open(e ? `price:${entryId(e)}` : "price:new", { kind: "price", target: e, initial: values, values });
  };
  return (
    <div class="rz-uebersicht rz-la" ref={root}>
      <PageTitle
        title={tr("storesPageTitle")}
        note={{ label: tr("storesOpenNote"), onOpen: p.onOpenNote }}
        onBack={p.onBack}
        backAlways
      />
      {p.conflict}
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {edits.said}
      </div>
      {ui.moved && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          {tr("storesChanged")}
        </p>
      )}
      <section aria-labelledby="rz-la-laeden">
        <h2 id="rz-la-laeden" class="rz-setup-unter">
          {tr("storesHeading")}
        </h2>
        {!note.stores.length && ui.form !== "store:new" && <p class="rz-ue-info">{tr("storesEmpty")}</p>}
        <StoreRows
          stores={note.stores}
          editing={d?.kind === "store" ? d.target?.id : undefined}
          form={forms.store}
          onOpen={openStore}
        />
        {ui.form === "store:new" || storeGone ? (
          forms.store()
        ) : (
          <button type="button" class="rz-knopf rz-knopf-klein" data-add="store" onClick={() => openStore(null)}>
            <Icon n="plus" large={15} /> {tr("storesAdd")}
          </button>
        )}
      </section>
      <section aria-labelledby="rz-la-preise">
        <h2 id="rz-la-preise" class="rz-setup-unter">
          {tr("pricesHeading")}
        </h2>
        {!groups.length && ui.form !== "price:new" && <p class="rz-ue-info">{tr("pricesEmpty")}</p>}
        <PriceGroups
          groups={groups}
          today={today}
          editing={d?.kind === "price" && d.target ? entryId(d.target) : undefined}
          form={forms.price}
          onOpen={openPrice}
        />
        {ui.form === "price:new" || priceGone ? (
          forms.price()
        ) : (
          <button type="button" class="rz-knopf rz-knopf-klein" data-add="price" onClick={() => openPrice(null)}>
            <Icon n="plus" large={15} /> {tr("priceAdd")}
          </button>
        )}
      </section>
    </div>
  );
}
