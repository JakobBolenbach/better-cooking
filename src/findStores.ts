// "Find stores" (issue #238, ADR 0012 "Markets"), the logic without Obsidian: what the user typed as a postcode and a town, what a chain's
// search ended with in words the page can show, the name a found market gets as a store, and the edit that adds it. The search itself is
// src/findStoresService.ts. Pure. Tested in tests/findStores.test.ts.

import { NeedsTown } from "./chains/kauflandMarkets";
import { failedOutcome } from "./fetchStatus";
import { FetchFailure, type ChainSource, type Market, type MarketSearch } from "./chains/types";
import { MAX_MARKETS_PER_CHAIN } from "./marketSearch";
import { cleanStoreName } from "./shopping";
import type { StoresEdit } from "./storesEdit";
import type { Stop } from "./stops";
import { storeId } from "./storesNote";

export interface FindQuery {
  zip?: string;
  town?: string;
}

/**
 * The postcode and the town of one typed line: "50667 Köln", "Köln 50667", "50667", "Berlin Spandau". Digits (with spaces, up to 5) are the
 * postcode, the rest is the town. Empty when nothing usable was typed.
 */
export function parseQuery(input: string): FindQuery {
  const text = input.replace(/\s+/g, " ").trim();
  const run = /\d(?:[\d ]*\d)?/.exec(text)?.[0] ?? "";
  const zip = run.replace(/\D/g, "").slice(0, 5);
  const town = (run ? text.replace(run, " ") : text).replace(/\d/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return { ...(zip ? { zip } : {}), ...(town ? { town } : {}) };
}

export type SearchStatus =
  | "found"
  /** The query fits no market of the chain. */
  | "none"
  /** A town in several postcode regions: "Please give a postcode". */
  | "ambiguous"
  /** Kaufland: the pages carry no postcode, the town is needed too. */
  | "needsTown"
  /** The list of the chain has not the shape the parser knows ("page changed, update needed"). */
  | "changed"
  | "blocked"
  | "offline"
  /** The service answered with an error (a 5xx): not "no connection". */
  | "server"
  | "error"
  | "cancelled";

/** What one chain's search came to. `markets` only for `found`, at most ten. */
export interface ChainSearch {
  chain: ChainSource;
  status: SearchStatus;
  markets: Market[];
  /** Results left out because they cannot be used (`MarketSearch.skipped`). */
  skipped?: number;
}

/** The result of a search that was read. */
export function foundOf(chain: ChainSource, search: MarketSearch): ChainSearch {
  if (search.ambiguous) return { chain, status: "ambiguous", markets: [] };
  const markets = search.markets.slice(0, MAX_MARKETS_PER_CHAIN);
  return {
    chain,
    status: markets.length ? "found" : "none",
    markets,
    ...(search.skipped ? { skipped: search.skipped } : {}),
  };
}

/** The result of a search that ended with an error. */
export function failedOf(chain: ChainSource, error: unknown): ChainSearch {
  if (error instanceof NeedsTown) return { chain, status: "needsTown", markets: [] };
  if (error instanceof FetchFailure && error.kind === "cancelled") return { chain, status: "cancelled", markets: [] };
  if (error instanceof FetchFailure && error.kind === "server") return { chain, status: "server", markets: [] };
  const status = failedOutcome(error, []).status;
  const mapped = status === "blocked" || status === "changed" || status === "offline" ? status : "error";
  return { chain, status: mapped, markets: [] };
}

/** The market's town: its own, else the last part of the label after the postcode ("..., 50667 Köln"). */
function townOf(m: Market): string {
  if (m.town) return m.town;
  return /\b\d{5}\s+([^,]+)$/.exec(m.label)?.[1]?.trim() ?? "";
}

/** The street part of a label ("Penny, Hauptstr. 1, 50667 Köln" gives "Hauptstr. 1"). */
const streetOf = (m: Market): string => (m.label.split(",").length >= 3 ? (m.label.split(",")[1] ?? "").trim() : "");

/**
 * The name the market gets as a store: "Penny Köln"; with the street when that name is taken, with the market id when that is taken too.
 * `taken` are the folded ids of the stores in the note.
 */
export function storeNameOf(chain: ChainSource, m: Market | null, taken: ReadonlySet<string>): string {
  const town = m ? townOf(m) : "";
  const street = m ? streetOf(m) : "";
  const tries = [
    [chain.name, town],
    [chain.name, town, street],
    [chain.name, town, street, m?.id ?? ""],
  ].map((parts) => cleanStoreName(parts.filter(Boolean).join(" ").replace(/[,;]+/g, " ")));
  return tries.find((n) => n && !taken.has(storeId(n))) ?? tries[2];
}

/** The edit that adds a found market (or, for a chain without markets, the chain) as a store. */
export function addStoreEdit(chain: ChainSource, m: Market | null, name: string): StoresEdit {
  return {
    kind: "addFoundStore",
    name,
    chain: chain.id,
    ...(m
      ? {
          market: {
            id: m.id,
            label: m.label,
            ...(m.region ? { region: m.region } : {}),
            ...(m.nextRegion ? { nextRegion: m.nextRegion } : {}),
            ...(m.lat !== undefined && m.lon !== undefined ? { lat: m.lat, lng: m.lon } : {}),
          },
        }
      : {}),
  };
}

/** Is this market (or, for a chain without markets, the chain) a stop of the note already (a row of the stops table or a store section of the beta)? */
export function isAdded(stops: readonly Stop[], chain: ChainSource, m: Market | null): boolean {
  return stops.some((s) => s.chainId === chain.id && (m === null || s.id === m.id));
}
