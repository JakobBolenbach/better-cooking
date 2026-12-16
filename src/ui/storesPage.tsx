// The page "Stores & prices" (issue #238, ADR 0012): the stores of the Stores note (name, place, distance) and the price book as a list
// grouped by item. The note stays the storage; every change goes through src/storesEdit.ts. Part of the UI from src/ui/App.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { todayIso } from "../parse";
import type { StoresEdit } from "../storesEdit";
import { parseStoresNote, type PriceEntry, type StoreInfo, type StoresNote } from "../storesNote";
import { blankPrice, entryId, groupPrices } from "../storesView";
import { language, locale, tr } from "../i18n";
import type { PricesApi } from "../fetchProgress";
import type { NearApi } from "../nearApi";
import type { MigrateApi } from "../migrateService";
import { NearSection } from "./nearSection";
import { FetchPricesBar } from "./fetchPricesBar";
import { MigrateBanner } from "./migrateBanner";
import { PageTitle } from "./pageTitle";
import { StoreForm } from "./storesForms";
import { PriceForm } from "./storesPriceForm";
import { retarget, startValues } from "./storesDraft";
import { PricesSection, StoresSection } from "./storesSections";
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
          lost={d.lost}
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
          lost={d.lost}
          onCancel={close}
          onRemove={d.target ? edits.removePrice : undefined}
        />
      ),
  };
}

export function StoresPage(p: {
  /** Text of the Stores note ("" without a note). */
  text: string;
  /** Text of the shopping list note: the default plan's visited markets, for the fetch bar (src/visitedMarkets.ts). */
  shopping?: string;
  /** The text of the prices notes per chain id and "Fetch prices" (#238); unset: no button. */
  catalogs?: Record<string, string>;
  prices?: PricesApi;
  /** "Where do you shop?" (#330): the place, the radius search and the map. Unset: only "Other store". */
  near?: NearApi;
  /** The switch to prices per chain (#327): a banner while a section or a note of the beta waits. */
  migration?: MigrateApi;
  /** Why the note was or was not written. */
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  ui: StoresUi;
  onOpenNote: () => void;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** A notice about two notes for the Stores note, shown under the title. */
  conflict?: ComponentChildren;
}) {
  const note = useMemo(() => parseStoresNote(p.text), [p.text]);
  const today = todayIso();
  const groups = useMemo(() => groupPrices(note.prices, today, locale()), [note, today, language()]);
  const root = useRef<HTMLDivElement>(null);
  const { ui } = p;
  // A request of the plan's "Fix it" that is still open when the page is left is dropped: it must not move the focus on a later visit (#660).
  useEffect(() => () => ui.setStopFocus(null), []);
  const edits = useStoresEdits({ ui, onEdit: p.onEdit, root });
  const forms = formsFor({ note, ui, edits });
  const [nearSaid, setNearSaid] = useState("");
  // The note moved on while the form was open: the form is pointed at the note as it is now, with what was typed.
  useEffect(() => {
    if (ui.moved && ui.draft) {
      const next = retarget(ui.draft, note);
      if (next !== ui.draft) ui.setDraft(next);
    }
  }, [ui.moved, note]);
  const openStore = (s: StoreInfo | null) => {
    const values = startValues(s);
    ui.open(s ? `store:${s.id}` : "store:new", { kind: "store", target: s, initial: values, values });
  };
  const visited = useMemo(
    () => p.prices?.visited?.(p.shopping ?? "", p.text, p.catalogs),
    [p.prices, p.shopping, p.text, p.catalogs],
  );
  const openPrice = (e: PriceEntry | null) => {
    const values = e?.fields ?? blankPrice("", today);
    ui.open(e ? `price:${entryId(e)}` : "price:new", { kind: "price", target: e, initial: values, values });
  };
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-la" ref={root}>
      <PageTitle
        title={tr("storesPageTitle")}
        note={{ label: tr("storesOpenNote"), onOpen: p.onOpenNote }}
        onBack={p.onBack}
        backLabel={p.backLabel}
        backAlways
      />
      {p.conflict}
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {edits.said}
      </div>
      {ui.moved && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          {tr("storesChanged")}
          {ui.draft?.kind === "store" && ui.draft.existing ? ` ${tr("storesNowExists")}` : ""}
        </p>
      )}
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {nearSaid}
      </div>
      {p.migration && <MigrateBanner api={p.migration} stores={p.text} catalogs={p.catalogs} />}
      {/* With "Where do you shop?" on the page the block says what is needed; the bar does not say it a second time. */}
      {p.prices && (
        <FetchPricesBar
          api={p.prices}
          stores={p.text}
          catalogs={p.catalogs}
          visited={visited}
          hint={!p.near}
          onPlace={p.near ? () => ui.setNearFocus(true) : undefined}
        />
      )}
      {p.near && (
        <NearSection
          api={p.near}
          text={p.text}
          catalogs={p.catalogs}
          foundRegions={(text) => p.prices?.foundRegions?.(text) ?? {}}
          notFound={(text) => p.prices?.notFound?.(text) ?? {}}
          searchWatch={p.prices}
          onEdit={p.onEdit}
          focus={ui.nearFocus}
          onFocused={() => ui.setNearFocus(false)}
          focusChain={ui.stopFocus}
          onChainFocused={() => ui.setStopFocus(null)}
          announce={setNearSaid}
        />
      )}
      <StoresSection note={note} ui={ui} form={forms.store} onOpen={openStore} />
      <PricesSection note={note} groups={groups} today={today} ui={ui} form={forms.price} onOpen={openPrice} />
    </div>
  );
}
