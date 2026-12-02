// "Find stores" on the page "Stores & prices" (issue #238, ADR 0012 "Markets"): the user types a postcode or a town, ticks the chains (all
// by default) and taps "Search"; only then is anything asked, only the ticked chains, one after the other, with a cancel. Each chain's result
// lists at most ten markets to add by a tap (or says why there is none); Aldi Nord and Aldi Süd need no market and are one entry each (one
// of them is left out only where the postcode makes it unlikely, src/chains/aldiRegion.ts). An added store is written to the Stores note
// (src/storesFound.ts) and the page offers to fetch its prices at once. Part of the UI from
// src/ui/storesSections.tsx (Preact). The logic is src/findStores.ts, the search src/findStoresService.ts.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { CHAINS } from "../chains";
import { splitByAldiRegion, type AldiHidden, type RegionSplit } from "../chains/aldiRegion";
import type { ChainSource, Market } from "../chains/types";
import { addStoreEdit, isAdded, parseQuery, storeNameOf, type ChainSearch, type SearchStatus } from "../findStores";
import type { PricesApi } from "../fetchProgress";
import type { FindProgress, FindStoresApi } from "../findStoresService";
import { tr, type Key } from "../i18n";
import type { StoresEdit } from "../storesEdit";
import type { Stop } from "../stops";
import { storeId, type StoreInfo } from "../storesNote";
import { Field } from "./storesFields";
import type { StoresResult } from "./storesUi";

const WHY: Record<Exclude<SearchStatus, "found">, Key> = {
  none: "findNone",
  ambiguous: "findAmbiguous",
  needsTown: "findNeedsTown",
  changed: "findChanged",
  blocked: "findBlocked",
  offline: "findOffline",
  error: "findError",
  cancelled: "findCancelled",
};

/** The sentence for a chain the postcode makes unlikely (Aldi Nord in Aldi Süd's area, Aldi Süd in Aldi Nord's). */
const HIDDEN: Record<AldiHidden, Key> = { nordNoStores: "findAldiNordHidden" };

function AddRow(p: { label: string; added: boolean; busy: boolean; onAdd: () => void }) {
  return (
    <li class="rz-fi-zeile">
      <span class="rz-fi-name">{p.label}</span>
      {p.added ? (
        <span class="rz-leise">✓ {tr("findAdded")}</span>
      ) : (
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          disabled={p.busy}
          aria-label={tr("findAddLabel", { label: p.label })}
          onClick={p.onAdd}
        >
          {tr("findAdd")}
        </button>
      )}
    </li>
  );
}

/** The results of one chain: its markets, or the reason there are none. */
function ChainResult(p: {
  result: ChainSearch;
  stops: Stop[];
  busy: boolean;
  onAdd: (chain: ChainSource, m: Market) => void;
}) {
  const { result: r } = p;
  return (
    <section class="rz-fi-kette" aria-label={r.chain.name}>
      <h3 class="rz-fi-kopf">{r.chain.name}</h3>
      {r.status === "found" ? (
        <ul class="rz-fi-liste">
          {r.markets.map((m) => (
            <AddRow
              key={m.id}
              label={m.label}
              added={isAdded(p.stops, r.chain, m)}
              busy={p.busy}
              onAdd={() => p.onAdd(r.chain, m)}
            />
          ))}
        </ul>
      ) : (
        <p class="rz-leise">{tr(WHY[r.status])}</p>
      )}
    </section>
  );
}

/** What the page remembers of one search: what came back and which chains were ticked (the chains without markets are shown without any request). */
interface Shown extends Pick<RegionSplit, "hidden"> {
  results: ChainSearch[];
  aldi: ChainSource[];
}

/** Is a price fetch on? Drawn again when it starts or ends. */
function useFetching(api?: PricesApi): boolean {
  const [, tick] = useState(0);
  useEffect(() => api?.subscribe(() => tick((n) => n + 1)), [api]);
  return api?.state().running ?? false;
}

export function FindStores(p: {
  finder: FindStoresApi;
  /** The stores of the Stores note (their names are taken) and its stops (a market that is a stop is added already). */
  stores: StoreInfo[];
  stops: Stop[];
  onEdit: (edit: StoresEdit) => Promise<StoresResult>;
  onClose: () => void;
  /** Drawn under the results once a store was added: the "Fetch prices" bar (told whether a search is on). */
  after?: (searching: boolean) => ComponentChildren;
  /** The price fetch: while its run is on, "Search" is off (only one of the two sends requests at a time). */
  prices?: PricesApi;
}) {
  const fetching = useFetching(p.prices);
  const [query, setQuery] = useState("");
  const [ticked, setTicked] = useState<string[]>(CHAINS.map((c) => c.id));
  const [error, setError] = useState("");
  /** The note could not take the store (the name or the market is there already). */
  const [clash, setClash] = useState(false);
  const [progress, setProgress] = useState<FindProgress | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const search = async (e: Event) => {
    e.preventDefault();
    if (running.current) return;
    const chains = CHAINS.filter((c) => ticked.includes(c.id));
    const q = parseQuery(query);
    const asks = chains.filter((c) => c.needsMarket);
    if (!chains.length) return setError(tr("findNeedChain"));
    if (asks.length && !q.zip && !q.town) return setError(tr("findNeedQuery"));
    setError("");
    setClash(false);
    setSaved("");
    setShown(null);
    running.current = true;
    try {
      const results = asks.length ? await p.finder.search(q, asks, setProgress) : [];
      const split = splitByAldiRegion(
        chains.filter((c) => !c.needsMarket),
        q.zip,
      );
      setShown({ results, aldi: split.offered, hidden: split.hidden });
    } finally {
      running.current = false;
      setProgress(null);
    }
  };

  const add = async (chain: ChainSource, m: Market | null) => {
    const name = storeNameOf(chain, m, new Set([...p.stores.map((s) => s.id), ...p.stops.map((s) => storeId(s.name))]));
    setBusy(true);
    try {
      const r = await p.onEdit(addStoreEdit(chain, m, name));
      setClash(false);
      if (r === "written") setSaved(name);
      else if (r !== "failed") setClash(true);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const asking = progress && CHAINS.find((c) => c.id === progress.asking);
  return (
    <section class="rz-la-form rz-fi" aria-labelledby="rz-fi-titel" data-form="find">
      <h3 id="rz-fi-titel" class="rz-setup-unter">
        {tr("findTitle")}
      </h3>
      <form class="rz-fi-suche" onSubmit={(e) => void search(e)} noValidate>
        <Field
          id="rz-fi-ort"
          label={tr("findQuery")}
          value={query}
          onInput={setQuery}
          hint={tr("findQueryHint")}
          error={error}
          autofocus
        />
        <fieldset class="rz-sp-laeden">
          <legend class="rz-leise">{tr("findChains")}</legend>
          {CHAINS.map((c) => (
            <label key={c.id} class="rz-haken-zeile rz-sp-wahl">
              <input type="checkbox" checked={ticked.includes(c.id)} onChange={() => toggle(c.id)} />
              {c.name}
            </label>
          ))}
        </fieldset>
        <p class="rz-leise rz-la-hinweis">{tr("findPrivacy")}</p>
        {fetching && (
          <p class="rz-leise" role="status">
            {tr("findFetching")}
          </p>
        )}
        <div class="rz-la-knoepfe">
          <button type="submit" class="rz-knopf rz-knopf-haupt" disabled={!!progress || fetching}>
            {tr("findSearch")}
          </button>
          {progress ? (
            <button type="button" class="rz-knopf" onClick={() => p.finder.cancel()}>
              {tr("findCancel")}
            </button>
          ) : (
            <button type="button" class="rz-knopf" onClick={p.onClose}>
              {tr(saved ? "findClose" : "storeCancel")}
            </button>
          )}
        </div>
      </form>
      {progress && (
        <p class="rz-leise" role="status">
          {tr("findAsking", { chain: asking?.name ?? "" })}
        </p>
      )}
      {clash && (
        <p class="rz-la-fehler" role="alert">
          {tr("findClash")}
        </p>
      )}
      {saved && (
        <p class="rz-fi-gespeichert" role="status">
          {tr("findSaved", { name: saved })}
        </p>
      )}
      {saved && p.after?.(!!progress)}
      {shown && (
        <div class="rz-fi-ergebnis">
          {shown.aldi.map((c) => (
            <section key={c.id} class="rz-fi-kette" aria-label={c.name}>
              <h3 class="rz-fi-kopf">{c.name}</h3>
              <ul class="rz-fi-liste">
                <AddRow label={c.name} added={isAdded(p.stops, c, null)} busy={busy} onAdd={() => void add(c, null)} />
              </ul>
              <p class="rz-leise">{tr("findAldiNote")}</p>
            </section>
          ))}
          {shown.hidden.map((h) => (
            <section key={h.chain.id} class="rz-fi-kette" aria-label={h.chain.name}>
              <h3 class="rz-fi-kopf">{h.chain.name}</h3>
              <p class="rz-leise">{tr(HIDDEN[h.why])}</p>
              <ul class="rz-fi-liste">
                <AddRow
                  label={h.chain.name}
                  added={isAdded(p.stops, h.chain, null)}
                  busy={busy}
                  onAdd={() => void add(h.chain, null)}
                />
              </ul>
            </section>
          ))}
          {shown.results.map((r) => (
            <ChainResult
              key={r.chain.id}
              result={r}
              stops={p.stops}
              busy={busy}
              onAdd={(chain, m) => void add(chain, m)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
