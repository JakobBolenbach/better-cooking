// The page "Shopping plan" (#238, ADR 0012): a cheap plan for the open items of the shopping list from the Stores note's prices, per store
// with a subtotal, the total and notes. Display only: it takes the two notes' texts and the settings and has no way to change a note.
// Part of the UI from src/ui/App.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useEffect, useMemo } from "preact/hooks";
import { todayIso } from "../parse";
import type { Settings } from "../settings";
import { shopSettingsOf } from "../shopPlanItems";
import { lacking as lackingOf, nothingPriced, type PlanEmpty } from "../shopPlanView";
import { tr } from "../i18n";
import type { PricesApi } from "../fetchProgress";
import type { MigrateApi } from "../migrateService";
import { FetchPricesBar } from "./fetchPricesBar";
import { needsInput } from "../nearHint";
import { NeedsInputHint } from "./needsInputHint";
import { MigrateBanner } from "./migrateBanner";
import { PageTitle } from "./pageTitle";
import { Icon } from "./icons";
import { Missing, Notes } from "./shopPlanParts";
import { StoreSections } from "./shopPlanStores";
import { Recommendation } from "./shopPlanTotal";
import { PlanOptions } from "./shopPlanOptions";
import { PriceSheet } from "./priceSheet";
import type { PriceSheetRef } from "./shoppingUi";
import { RejectedBar } from "./rejectedBar";
import { ReferenceSection } from "./shopPlanRef";
import { referenceFlags, useSourcesNote } from "./useSourcesNote";
import { useChoice } from "./useChoice";
import { usePlanData } from "./usePlanData";
import { RouteBlock, type RouteKit } from "./shopPlanRoute";
import type { StoresEdit } from "../storesEdit";
import type { ShopPlanUi } from "./shopPlanUi";
import { ownValue } from "../ownKeys";

/** The text of the first missing thing, as a hint above a plan that holds reference prices only (D9). */
function Lacking({ why, place }: { why: "noStores" | "noPrices"; place: boolean }) {
  const key = why === "noStores" ? (place ? "shopPlanEmptyPlaceOnly" : "shopPlanEmptyNoPlace") : "shopPlanEmptyPrices";
  return (
    <ul class="rz-sp-hinweise">
      <li class="rz-hinweis">{tr(key)}</li>
    </ul>
  );
}

function Empty(p: { why: PlanEmpty; onStores: () => void; place?: boolean }) {
  const text = {
    noStores: p.place ? "shopPlanEmptyPlaceOnly" : "shopPlanEmptyNoPlace",
    noPrices: "shopPlanEmptyPrices",
    noItems: "shopPlanEmptyItems",
    noMatch: "shopPlanEmptyMatch",
  } as const;
  return (
    <div class="rz-leer rz-ek-leer">
      <span class="rz-leer-icon">
        <Icon n="wagen" large={30} />
      </span>
      <p>{tr(text[p.why])}</p>
      {p.why !== "noItems" && (
        <button type="button" class="rz-knopf" onClick={p.onStores}>
          {tr("storesLink")}
        </button>
      )}
    </div>
  );
}

/** The stores whose fetched-prices note is damaged, where the plan has no list of notes to show it in. */
function Damaged({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <ul class="rz-sp-hinweise">
      <li class="rz-hinweis">{tr("shopPlanDamaged", { stores: names.join(", ") })}</li>
    </ul>
  );
}

export function ShopPlanPage(p: {
  /** Text of the shopping list note and of the Stores note ("" without a note). */
  shopping: string;
  stores: string;
  /** Text of the fetched-prices note per chain id (none: the plan works from the price book alone). */
  catalogs?: Record<string, string>;
  /** "Fetch prices" (#238); unset: no button. */
  prices?: PricesApi;
  /** The switch to prices per chain (#327): a banner while a section or a note of the beta waits. */
  migration?: MigrateApi;
  /** Writes a product choice to the Stores note ("Not this product", "Always this one"). */
  onEdit?: (edit: StoresEdit) => Promise<unknown>;
  settings: Settings;
  ui: ShopPlanUi;
  /** The map and the link of the route (#337): the version for the tiles' User-Agent, the tile transport, phone or computer. Unset: no map. */
  routeKit?: RouteKit;
  /** What the last radius search answered per chain (src/searchState.ts). */
  searchRecord?: unknown;
  /** The price sheet of a row (the same sheet as on the list by store); the state lives in the App (Esc closes it). Unset: rows are not tappable. */
  sheet?: PriceSheetRef | null;
  onSheet?: (ref: PriceSheetRef | null) => void;
  /** "Go to the list by store": sets the sort and opens the shopping list. Unset: no button. */
  onList?: () => void;
  onStores: () => void;
  /** The hint's button: to "Where do you shop?" on the Stores page (#330). Unset: it leads to the Stores page. */
  onNear?: () => void;
  /** The reference hint's button: opens the setting "Fetch reference prices". Unset: no button. */
  onSettings?: () => void;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** A notice about two notes for the Stores note, shown under the title. */
  conflict?: ComponentChildren;
}) {
  const { mode } = p.ui;
  const today = todayIso();
  const settings = shopSettingsOf(p.settings);
  const reference = referenceFlags({ ...p, today });
  const { input, chosen, empty, view, visited } = usePlanData({
    shopping: p.shopping,
    stores: p.stores,
    catalogs: p.catalogs ?? {},
    searchRecord: p.searchRecord,
    today,
    settings,
    mode,
    picked: p.ui.picked,
    storeCount: p.ui.storeCount,
    reference,
  });
  const { rejected, undo, choose } = useChoice(p.onEdit);
  const why = empty ?? (view && nothingPriced(view) ? "noMatch" : null);
  // The summary of what was searched and the hint: under the plan, under "no match" and under "no prices".
  const sources = useSourcesNote({ ...p, today, visited }, reference, input, view?.sources, empty);
  const missing = lackingOf(input);
  const damaged = input.stores.filter((st) => ownValue(input.fetched, st.id)?.state === "damaged").map((st) => st.name);
  const lacking = useMemo(() => needsInput(p.stores), [p.stores]);
  const open = p.onSheet ? (store: string, item: number) => p.onSheet?.({ store, item }) : undefined;
  const sheet = useMemo(() => {
    const st = view?.stores.find((x) => x.name === p.sheet?.store);
    const line = st?.lines.find((l) => l.item === p.sheet?.item);
    return st && line ? { store: st.name, line } : null;
  }, [view, p.sheet]);
  // A plan that is worked out again without the line (a choice was written, the list changed) takes the sheet with it.
  useEffect(() => {
    if (p.sheet && !sheet) p.onSheet?.(null);
  }, [p.sheet, sheet]);
  const toggle = (id: string) => p.ui.setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-einkauf rz-sp" role="region" aria-labelledby="rz-titel">
      <PageTitle title={tr("shopPlanTitle")} onBack={p.onBack} backAlways backLabel={p.backLabel} />
      {p.conflict}
      {p.settings.moveUnfinished && <p class="rz-leise">{tr("moveUnfinishedHint")}</p>}
      {p.migration && <MigrateBanner api={p.migration} stores={p.stores} catalogs={p.catalogs} />}
      {p.prices && (
        <FetchPricesBar
          api={p.prices}
          stores={p.stores}
          catalogs={p.catalogs}
          visited={visited}
          onPlace={p.onNear ?? p.onStores}
          openBack={sources.bar.openBack}
          onAnswer={sources.bar.onAnswer}
        />
      )}
      {lacking && <NeedsInputHint onNear={p.onNear ?? p.onStores} />}
      {empty ? (
        <>
          {!(lacking && empty === "noStores") && <Empty why={empty} onStores={p.onStores} place={!!input.home} />}
          <Damaged names={sources.note ? [] : damaged} />
          {sources.note}
        </>
      ) : (
        <>
          {view && !why && (
            <>
              {rejected && choose && <RejectedBar choice={rejected} onUndo={undo} />}
              {missing && !(missing === "noStores" && lacking) && <Lacking why={missing} place={!!input.home} />}
              <Recommendation view={view} mode={mode} items={input.items.length} onList={p.onList} />
            </>
          )}
          <PlanOptions
            mode={mode}
            onMode={p.ui.setMode}
            max={settings.maxStores}
            stores={input.stores}
            chosen={chosen}
            onToggle={toggle}
            variants={view?.variants ?? []}
            onPick={p.ui.setStoreCount}
            startOpen={!!why}
          />
          {why && (
            <>
              <Empty why={why} onStores={p.onStores} place={!!input.home} />
              <Damaged names={sources.note ? [] : damaged} />
              {sources.note}
            </>
          )}
          {view && !why && (
            <>
              {view.route && <RouteBlock route={view.route} kit={p.routeKit} />}
              <StoreSections stores={view.stores} onOpen={open} />
              {view.reference && <ReferenceSection reference={view.reference} />}
              {sources.note}
              <Missing items={view.missing} fullRange={view.fullRange} />
              <Notes view={view} mode={mode} sourced={!!sources.note} />
            </>
          )}
          {sheet && (
            <PriceSheet store={sheet.store} line={sheet.line} onChoice={choose} onClose={() => p.onSheet?.(null)} />
          )}
        </>
      )}
    </div>
  );
}
