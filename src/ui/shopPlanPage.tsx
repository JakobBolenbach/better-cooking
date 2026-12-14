// The page "Shopping plan" (#238, ADR 0012): a cheap plan for the open items of the shopping list from the Stores note's prices, per store
// with a subtotal, the total and notes. Display only: it takes the two notes' texts and the settings and has no way to change a note.
// Part of the UI from src/ui/App.tsx (Preact).
import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import { todayIso } from "../parse";
import type { Settings } from "../settings";
import { visitedMarkets } from "../visitedMarkets";
import { planInput, runPlan, shopSettingsOf } from "../shopPlanItems";
import { lacking as lackingOf, nothingPriced, planEmpty, planView, type PlanEmpty } from "../shopPlanView";
import { tr } from "../i18n";
import type { PricesApi } from "../fetchProgress";
import type { MigrateApi } from "../migrateService";
import { FetchPricesBar } from "./fetchPricesBar";
import { needsInput } from "../nearHint";
import { NeedsInputHint } from "./needsInputHint";
import { MigrateBanner } from "./migrateBanner";
import { PageTitle } from "./pageTitle";
import { Icon } from "./icons";
import { Missing, Notes, StoreSections, Total, type PlanChoice } from "./shopPlanParts";
import { ReferenceSection } from "./shopPlanRef";
import { referenceFlags, useSourcesNote } from "./useSourcesNote";
import { useChoice } from "./useChoice";
import { PlanVariants } from "./shopPlanVariants";
import { RouteBlock, type RouteKit } from "./shopPlanRoute";
import type { StoresEdit } from "../storesEdit";
import type { PlanMode, ShopPlanUi } from "./shopPlanUi";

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

/** "<product> will not be suggested again" with a way back; stays until the next tap. */
function RejectedBar({ choice, onUndo }: { choice: PlanChoice; onUndo: () => void }) {
  return (
    <div class="rz-plan-rueckgaengig" role="status">
      <span>{tr("shopPlanRejected", { product: choice.product })}</span>
      <button
        type="button"
        class="rz-knopf rz-knopf-klein"
        aria-label={tr("planUndoFor", { title: choice.product })}
        onClick={onUndo}
      >
        {tr("planUndo")}
      </button>
    </div>
  );
}

function Controls(p: {
  mode: PlanMode;
  onMode: (m: PlanMode) => void;
  max: number;
  stores: { id: string; name: string }[];
  chosen: string[];
  onToggle: (id: string) => void;
}) {
  const modes: [PlanMode, string][] = [
    ["atMost", tr("shopPlanModeBest", { n: p.max })],
    ["chosen", tr("shopPlanModeChosen")],
  ];
  return (
    <div class="rz-sp-steuer">
      <div class="rz-segment rz-sp-modi" role="radiogroup" aria-label={tr("shopPlanModes")}>
        {modes.map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={p.mode === m}
            class={p.mode === m ? "an" : ""}
            onClick={() => p.onMode(m)}
          >
            {label}
          </button>
        ))}
      </div>
      {p.mode === "chosen" && (
        <fieldset class="rz-sp-laeden">
          <legend class="rz-leise">{tr("shopPlanPick")}</legend>
          {p.stores.map((s) => (
            <label key={s.id} class="rz-haken-zeile rz-sp-wahl">
              <input type="checkbox" checked={p.chosen.includes(s.id)} onChange={() => p.onToggle(s.id)} />
              {s.name}
            </label>
          ))}
          {p.chosen.length === 0 && <p class="rz-leise">{tr("shopPlanPickNone")}</p>}
        </fieldset>
      )}
    </div>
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
  const { mode, picked } = p.ui;
  const today = todayIso();
  const settings = shopSettingsOf(p.settings);
  const input = useMemo(
    () =>
      planInput(p.shopping, p.stores, {
        catalogs: p.catalogs ?? {},
        today,
        includeAppOnly: settings.includeAppOnly,
        searchRecord: p.searchRecord,
      }),
    [p.shopping, p.stores, p.catalogs, today, settings.includeAppOnly, JSON.stringify(p.searchRecord ?? null)],
  );
  // The market the plan's route visits per chain: what a fetch asks (ADR 0012 D1, #628); worked out from the same notes as the plan.
  const visited = useMemo(
    () =>
      p.prices
        ? visitedMarkets(p.shopping, p.stores, {
            catalogs: p.catalogs ?? {},
            today,
            settings,
            searchRecord: p.searchRecord,
          })
        : undefined,
    [input, today, JSON.stringify(settings)],
  );
  const { rejected, undo, choose } = useChoice(p.onEdit);
  const ids = input.stores.map((s) => s.id);
  // Until the user ticks, every store is used; a store that is gone from the note is dropped.
  const chosen = (picked ?? ids).filter((id) => ids.includes(id));
  const empty = planEmpty(input);
  const none = mode === "chosen" && chosen.length === 0;
  const reference = referenceFlags({ ...p, today });
  const key = JSON.stringify([settings, today, mode, chosen, reference, p.ui.storeCount ?? null]);
  const view = useMemo(() => {
    if (empty || none) return null;
    const req = {
      today,
      mode,
      chosen,
      settings,
      reference,
      ...(p.ui.storeCount ? { storeCount: p.ui.storeCount } : {}),
    };
    return planView(runPlan(input, req), input, req);
  }, [input, key]);
  const why = empty ?? (view && nothingPriced(view) ? "noMatch" : null);
  // The summary of what was searched and the hint: under the plan, under "no match" and under "no prices".
  const sources = useSourcesNote({ ...p, today, visited }, reference, input, view?.sources, empty);
  const missing = lackingOf(input);
  const damaged = input.stores.filter((st) => input.fetched[st.id]?.state === "damaged").map((st) => st.name);
  const lacking = useMemo(() => needsInput(p.stores), [p.stores]);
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
          <Controls
            mode={mode}
            onMode={p.ui.setMode}
            max={settings.maxStores}
            stores={input.stores}
            chosen={chosen}
            onToggle={toggle}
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
              {rejected && choose && <RejectedBar choice={rejected} onUndo={undo} />}
              {missing && !(missing === "noStores" && lacking) && <Lacking why={missing} place={!!input.home} />}
              <PlanVariants variants={view.variants} onPick={p.ui.setStoreCount} />
              {view.route && <RouteBlock route={view.route} kit={p.routeKit} />}
              <StoreSections stores={view.stores} onChoice={choose} />
              {view.reference && <ReferenceSection reference={view.reference} />}
              <Total view={view} />
              {sources.note}
              <Missing items={view.missing} fullRange={view.fullRange} />
              <Notes view={view} mode={mode} sourced={!!sources.note} />
            </>
          )}
        </>
      )}
    </div>
  );
}
