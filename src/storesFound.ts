// What "Find stores" writes into the Stores note (issue #238, ADR 0012 "Markets", D4): a market the user picked becomes a row of the stops table
// (`## Filialen` / `## Branches`) with `Use` = `yes`, the chain, the store's name, the market's label as its address and the market's id; a chain
// without markets (Aldi Nord) becomes a row without an id (kind (a) of D4). No store section with a chain, market, region or prices line is
// written any more: prices are per chain and the region lives in the chain's note (issue #327). The texts come from a retailer's page, so each
// is made one line first and defused last (cell text, src/stopsWrite.ts). Pure, no Obsidian. Used by src/storesEdit.ts. Tested in
// tests/storesFound.test.ts.

import { cleanText } from "./chains/common";
import { chainOf } from "./chains";
import { oneLine } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import type { EditReason } from "./noteEdit";
import { marketId } from "./priceCatalogNames";
import { foldName } from "./shopPrices";
import { PRICE_HEADINGS, STOPS_HEADINGS, cellText, storeHeading } from "./storesCells";
import { CHAIN_SLUG } from "./storesChain";
import { fenced, storeSections } from "./storesNote";
import { inGermany } from "./stopGeo";
import { chainIdOf, idKey, idValid, type Stop } from "./stops";
import { planStops } from "./stopsPlan";
import { applyStopsMerge } from "./stopsWrite";

/** The market a store is added with: the chain's id and label (Penny's region is read from the chain's list when prices are fetched). */
export interface FoundMarket {
  id: string;
  label: string;
  region?: string;
  nextRegion?: string;
  /** The market's position where the chain's list gives one (EDEKA's search page); written to the Coordinates cell, so the stop is on the route. */
  lat?: number;
  lng?: number;
}

/** Where a new store section goes: before the price book section, else at the end (undefined). */
export function newStoreAt(lines: string[]): number | undefined {
  return storeSections(lines, fenced(lines)).find((s) => PRICE_HEADINGS.includes(foldName(s.name)))?.start;
}

/**
 * Adds a stop for a chain (and market). Nothing is written when a stop of the note has the market id (`clash`), when a stop of the chain has the
 * name already (`clash`), or when an id or a text would not read back (`noop`). A chain without markets (`market` undefined) adds the chain alone.
 */
export function addFoundStore(
  lines: string[],
  e: { name: string; chain: string; market?: FoundMarket },
  lang: NoteLang,
): EditReason | undefined {
  const { clean: name } = storeHeading(cellText(oneLine(e.name)));
  if (!name || [...PRICE_HEADINGS, ...STOPS_HEADINGS].includes(foldName(name)) || !CHAIN_SLUG.test(e.chain))
    return "noop";
  const chainId = chainIdOf(e.chain);
  const id = e.market ? marketId(e.market.id) : undefined;
  if (e.market && (id !== e.market.id || !idValid(id, chainId))) return "noop";
  const stops = planStops(lines.join("\n")).stops;
  const same = (s: Stop) => s.chainId === chainId;
  if (id && stops.some(({ stop }) => stop.id && idKey(stop.chainId, stop.id) === idKey(chainId, id))) return "clash";
  if (stops.some(({ stop }) => same(stop) && foldName(stop.name) === foldName(name))) return "clash";
  const stop: Stop = {
    chain: chainOf(e.chain)?.name ?? cleanText(e.chain, 40),
    ...(chainId ? { chainId } : {}),
    name: cleanText(name, 80),
    address: cleanText(e.market?.label ?? "", 160),
    ...(id ? { id } : {}),
    ...(e.market && placed(e.market) ? { lat: e.market.lat, lng: e.market.lng } : {}),
    use: "yes",
  };
  applyStopsMerge(
    lines,
    { rows: [{ stop, changed: false, outside: false }], removed: [], counts: noCounts(), written: [] },
    lang,
  );
  return undefined;
}

const placed = (m: FoundMarket): m is FoundMarket & { lat: number; lng: number } =>
  m.lat !== undefined && m.lng !== undefined && inGermany(m.lat, m.lng);

const noCounts = () => ({
  added: 1,
  filled: 0,
  removed: 0,
  pruned: 0,
  prunedFailed: [],
  outside: 0,
  dropped: 0,
  ignored: 0,
  failed: [],
});
