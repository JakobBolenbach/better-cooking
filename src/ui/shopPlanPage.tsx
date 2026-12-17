// The page "Shopping plan" (#238, ADR 0012), a short decision since #647 (ADR 0016, amendment of 15.12.2026): the sentence, the one total and the button "Zur Liste nach Laden",
// "Andere Varianten", the route, a compact row per item and store (a tap opens the price sheet), the folded missing items and notes. A cheap plan for the open items of the
// shopping list from the Stores note's prices. Display only: it takes the two notes' texts and the settings and has no way to change a note (the choices of the sheet go through `onEdit`) or a setting (the stepper of the maximum of stores, #675, goes through `onMaxStores`).
// Part of the UI from src/ui/App.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { todayIso } from "../parse";
import type { Settings } from "../settings";
import { listItems, shopSettingsOf } from "../shopPlanItems";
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
import { Missing, Notes, StateNotes } from "./shopPlanParts";
import { StoreSections } from "./shopPlanStores";
import { Recommendation } from "./shopPlanTotal";
import { PlanOptions } from "./shopPlanOptions";
import { MaxOver, type SetMax } from "./shopPlanMax";
import { PriceSheet } from "./priceSheet";
import { buyAtOf, noPriceNote, useMovedFocus } from "./buyAt";
import type { PriceSheetRef } from "./shoppingUi";
import { useSheetLine } from "./useSheetLine";
import { useOtherPrimary } from "./useOtherPrimary";
import { lineTotals } from "../shoppingByStore";
import { ReferenceSection } from "./shopPlanRef";
import { referenceFlags, useSourcesNote } from "./useSourcesNote";
import { pinWriter } from "./pinWriter";
import { usePlanData } from "./usePlanData";
import { RouteBlock, type RouteKit } from "./shopPlanRoute";
import type { StoresEdit } from "../storesEdit";
import type { ShopPlanUi } from "./shopPlanUi";
import { ownValue } from "../ownKeys";

/** No fetched-prices notes: one object, so the plan is not worked out again at every drawing (the sheet of a row closes when the plan is replaced). */
const NO_CATALOGS: Record<string, string> = {};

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
  /** Writes the store of an item chosen by hand to the Stores note ("Buy at" in the price sheet). */
  onEdit?: (edit: StoresEdit) => Promise<unknown>;
  settings: Settings;
  /** Writes the setting "Stores per plan" (the same one the settings page writes); unset: no stepper and no button to raise it. */
  onMaxStores?: (next: (current: number) => number) => Promise<unknown> | void;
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
  /** "Fix it" at a store that is not on the route: the Stores page at the row of that chain (#660). Unset: no button. */
  onFixStore?: (chain: string) => void;
  /** The reference hint's button: opens the setting "Fetch reference prices". Unset: no button. */
  onSettings?: () => void;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** A notice about two notes for the Stores note, shown under the title. */
  conflict?: ComponentChildren;
}) {
  const { mode } = p.ui;
  // The setting is written through the host; the app draws the page again with the new settings (like after a write in the settings page), and the plan follows.
  const [said, say] = useState<string>();
  const focusSentence = useRef(false);
  const setMax: SetMax | undefined = p.onMaxStores
    ? (next, focus) => {
        p.ui.clearStoreCount();
        if (focus) focusSentence.current = true;
        say(undefined);
        // A write that fails leaves the setting as it was (the stepper then shows the old value); nothing else to do here.
        void Promise.resolve(p.onMaxStores?.(next)).catch(() => undefined);
      }
    : undefined;
  const today = todayIso();
  const settings = shopSettingsOf(p.settings);
  const reference = referenceFlags({ ...p, today });
  const { input, chosen, empty, view, visited } = usePlanData({
    shopping: p.shopping,
    stores: p.stores,
    catalogs: p.catalogs ?? NO_CATALOGS,
    searchRecord: p.searchRecord,
    today,
    settings,
    mode,
    picked: p.ui.picked,
    storeCount: p.ui.storeCount,
    reference,
  });
  const pin = pinWriter(p.onEdit);
  const remember = useMovedFocus(view, !!p.sheet);
  const why = empty ?? (view && nothingPriced(view) ? "noMatch" : null);
  // The summary of what was searched and the hint: under the plan, under "no match" and under "no prices".
  const sources = useSourcesNote({ ...p, today, visited }, reference, input, view?.sources, empty);
  const missing = lackingOf(input);
  const damaged = input.stores.filter((st) => ownValue(input.fetched, st.id)?.state === "damaged").map((st) => st.name);
  const lacking = useMemo(() => needsInput(p.stores), [p.stores]);
  const open = p.onSheet ? (store: string, item: number) => p.onSheet?.({ store, item }) : undefined;
  // An item without a price has no row: its place in the list of the items the plan does not buy opens the sheet (#659).
  const openMissing = p.onSheet ? (item: number) => p.onSheet?.({ store: "", item, unpriced: true }) : undefined;
  // The item numbers come from the list: the sheet closes when the list changes, not when a note is written (the automatic fetch writes price notes).
  const listKey = useMemo(() => listItems(p.shopping).lines.join("\n"), [p.shopping]);
  const sheet = useSheetLine(view, p.sheet ?? null, p.onSheet, listKey);
  // The one total is the list's plan line: the same function over every item of the plan (src/shoppingByStore.ts).
  const totals = useMemo(
    () => (view ? lineTotals(view, new Set(input.items.map((_, i) => i))) : null),
    [view, input.items.length],
  );
  const root = useRef<HTMLDivElement>(null);
  // After "Raise the maximum to N" the button is gone: the sentence takes the focus once the plan is drawn again, and the new maximum is said.
  useEffect(() => {
    if (!focusSentence.current) return;
    focusSentence.current = false;
    say(tr("shopMaxRaised", { n: settings.maxStores }));
    root.current?.querySelector<HTMLElement>(".rz-sp-satz")?.focus();
  }, [settings.maxStores]);
  const loud = !useOtherPrimary(root);
  const none = mode === "chosen" && chosen.length === 0;
  const toggle = (id: string) => p.ui.setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-einkauf rz-sp" role="region" aria-labelledby="rz-titel" ref={root}>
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
          {view && totals && !why && (
            <>
              {missing && !(missing === "noStores" && lacking) && <Lacking why={missing} place={!!input.home} />}
              <Recommendation
                view={view}
                mode={mode}
                totals={totals}
                onList={p.onList}
                loud={loud}
                said={said}
                extra={<MaxOver view={view} mode={mode} onSet={setMax} onSheet={p.onSheet} />}
              />
              <StateNotes view={view} sourced={!!sources.note} />
            </>
          )}
          <PlanOptions
            mode={mode}
            onMode={p.ui.setMode}
            max={settings.maxStores}
            onMax={setMax}
            stores={input.stores}
            chosen={chosen}
            onToggle={toggle}
            variants={view?.variants ?? []}
            onPick={p.ui.setStoreCount}
            startOpen={!!why || none}
          />
          {none && <p class="rz-leise">{tr("shopPlanPickNone")}</p>}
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
              <StoreSections stores={view.stores} onOpen={open} onFix={p.onFixStore} />
              {view.reference && <ReferenceSection reference={view.reference} />}
              {sources.note}
              <Missing items={view.missing} fullRange={view.fullRange} onOpen={openMissing} />
              <Notes view={view} mode={mode} />
            </>
          )}
          {sheet && (
            <PriceSheet
              store={sheet.store}
              line={sheet.line}
              name={view?.itemNames[sheet.item]}
              note={view ? noPriceNote(view, sheet.item) : undefined}
              buy={view ? buyAtOf(view, sheet.item, pin, { remember, rows: false }, mode) : undefined}
              onClose={() => p.onSheet?.(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
