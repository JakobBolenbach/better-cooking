// The "Fetch prices" bar (issue #238, ADR 0012 "When"), on the page "Shopping plan" and the page "Stores & prices": the button, the progress
// per store with a cancel, the summary of the last run, the banner for offers of a past week, "Fetch again" (which ignores freshness) and the
// one-time notice per device that says which hosts are asked, how much is read and what is sent. A run starts only from a tap here. The notice
// is an inline panel (no dialog layer), the menu a native `details`. Part of the UI from src/ui/subPages.tsx (Preact). The notices are in
// src/ui/fetchNotice.tsx, the lines and the menu in src/ui/fetchBarParts.tsx.
import { useEffect, useMemo, useState } from "preact/hooks";
import { barModel, needsFetch } from "../fetchBar";
import type { PricesApi, RunRequest } from "../fetchProgress";
import { tr } from "../i18n";
import { todayIso } from "../parse";
import {
  AutoSwitch,
  LargeAsk,
  MoreMenu,
  NoChain,
  Progress,
  StatusLines,
  useAskLarge,
  useFetchState,
} from "./fetchBarParts";
import { LargeLine } from "./fetchLarge";
import { Notice, useNotice } from "./fetchNotice";
import { useGate } from "./useGate";
import { useSearchVersion } from "./useSearchVersion";

/**
 * The api whose runs and big-download questions carry the stops the page's plan visits (ADR 0012 D1, #628), so a tap here asks the market of the plan the user sees. Every other
 * member is the service's own, called on the service itself.
 */
function withVisited(api: PricesApi, visited: Record<string, string> | undefined): PricesApi {
  if (!visited) return api;
  return new Proxy(api, {
    get(target, key) {
      if (key === "run") return (r: RunRequest = {}) => target.run({ visited, ...r });
      if (key === "largeSize" && target.largeSize) return (store: string) => target.largeSize?.(store, visited);
      const v: unknown = Reflect.get(target, key, target);
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

export function FetchPricesBar(p: {
  api: PricesApi;
  /** Text of the Stores note and the prices notes per store id. */
  stores: string;
  catalogs?: Record<string, string>;
  /** The stop ids the plan visits by chain id (src/visitedMarkets.ts); only the plan page knows them. */
  visited?: Record<string, string>;
  /** Say so when no store has a chain yet (the page "Stores & prices"). */
  hint?: boolean;
  /** Takes the user to the place block of the page: the button of the hint "Enter your place" (not shown without it). */
  onPlace?: () => void;
  /** A number that grows with each tap of the plan's hint "Allow reference prices": the bar then opens the notice of the way back (never a fetch). */
  openBack?: number;
  /** The user answered a notice (the device's answer about reference prices may have changed): the page reads it again. */
  onAnswer?: () => void;
}) {
  const api = useMemo(() => withVisited(p.api, p.visited), [p.api, p.visited]);
  const state = useFetchState(api);
  // Whoever holds the gate (a store search, also of a panel that is gone, or a fetch in its pre-phase) switches the buttons off and the bar says why (#300).
  const holder = useGate(api.requests);
  const locked = holder !== null;
  // While a run is on the bar shows only the progress: the day ledger is not read at every drawing of the counts.
  const closed = state.running ? true : (api.largeClosed?.() ?? true);
  // The answers of the store searches are read from the device, not from the props: a search that changes one (the note stays) and the day (a page left open over midnight) draw the model again.
  const searched = useSearchVersion(api);
  const day = todayIso();
  const model = useMemo(
    () =>
      barModel(
        p.stores,
        p.catalogs ?? {},
        day,
        closed,
        api.searches?.(p.stores),
        api.foundRegions?.(p.stores),
        p.visited,
      ),
    [p.stores, p.catalogs, closed, api, searched, day, p.visited],
  );
  const notice = useNotice(api, p.stores, p.catalogs);
  const large = useAskLarge(api, model);
  useEffect(() => {
    if (!p.openBack) return;
    notice.back();
    // The notice replaces the bar at the top of the page; bring it into view when the tap came from the hint further down.
    window.requestAnimationFrame(() =>
      activeDocument.querySelector("[data-reference-notice]")?.scrollIntoView?.({ block: "center" }),
    );
  }, [p.openBack]);
  // Read from the device each time (the notice may have just switched it on); a change draws the bar again.
  const [, again] = useState(0);
  const auto = api.autoOn();
  const setAuto = (on: boolean) => {
    api.setAuto(on);
    again((n) => n + 1);
  };
  if (state.running) return <Progress api={api} />;
  if (notice.open)
    return (
      <Notice
        api={api}
        stores={p.stores}
        catalogs={p.catalogs}
        kind={notice.kind}
        onYes={(auto, reference) => {
          notice.yes(auto, reference);
          p.onAnswer?.();
        }}
        onNo={() => {
          notice.no();
          p.onAnswer?.();
        }}
      />
    );
  // The notice comes first: the way back from the plan page asks also where there is no chain to fetch for.
  if (model.withChain === 0) return <NoChain model={model} hint={p.hint} onPlace={p.onPlace} />;
  if (large.asking && model.large) return <LargeAsk api={api} model={model} ask={large} />;
  const need = needsFetch(model);
  return (
    <section class={`rz-holen${need ? " rz-holen-alt" : ""}`} aria-label={tr("fetchButton")}>
      <StatusLines api={api} model={model} hint={p.hint} onPlace={p.onPlace} auto={auto} />
      {model.fetchable > 0 && api.confirmed() && <AutoSwitch auto={auto} onChange={setAuto} />}
      {model.fetchable > 0 && (
        <div class="rz-holen-knoepfe">
          <button
            type="button"
            class={`rz-knopf${need ? " rz-knopf-haupt" : ""}`}
            disabled={locked}
            onClick={() => notice.tap(false)}
          >
            {tr("fetchButton")}
          </button>
          <MoreMenu
            locked={locked}
            again={() => notice.tap(true)}
            back={api.referenceDeclined?.(p.stores, p.catalogs) ? notice.back : undefined}
          />
        </div>
      )}
      {locked && (model.fetchable > 0 || model.large) && (
        <p
          class="rz-hinweis"
          role="status"
          data-fetch-search-on={holder === "search" ? "" : undefined}
          data-fetch-starting={holder === "search" ? undefined : ""}
        >
          {tr(holder === "search" ? "fetchSearchOn" : "fetchStarting")}
        </p>
      )}
      {model.large && <LargeLine large={model.large} disabled={locked} onTap={large.ask} />}
    </section>
  );
}
