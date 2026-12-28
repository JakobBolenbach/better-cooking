// The planner's stores and price rows, keyed by chain (issue #327, #337, ADR 0012 D8). The planner gets one candidate per chain by the candidate rule
// (src/chainCandidates.ts): the chain's id is `storeId(<display name>)`, its stop the one it chose (position, name and address for the tour and the link;
// no position: not on the route), its `km` a hand `- Distance:` line of a legacy store section of that chain (the shortest); a stop with a position is measured by the tour. A store that no stop
// and no section ties to a chain stays as it is (hand-only, a plan candidate through the price book). A chain whose stops are all `no`, or `auto` outside
// the radius, is no candidate and its rows are inert, unless its search failed (rule 3, src/searchState.ts). Hand price rows whose Store cell names a stop, a legacy store or a
// chain are read as that chain's rows; nothing in the note is rewritten. Pure, no Obsidian. Tested in tests/chainPlanInput.test.ts.

import { switchedOff, type ChainKeyer, type ChainRef } from "./chainKeys";
import { chainWide, chooseStop, placedStops, regionExcludes, type SearchState } from "./chainCandidates";
import { CHAINS, chainOf } from "./chains";
import { addDays } from "./dates";
import { ROAD_FACTOR } from "./geoRoute";
import type { LatLng } from "./geo";
import type { CatalogHeader } from "./priceCatalog";
import { ownId, type Stop } from "./stops";
import { planStops } from "./stopsPlan";
import { isUsed, ownNote, placeOfText, stopChainId } from "./chainUse";
import { needsInput } from "./nearHint";
import type { Place } from "./storesPlace";
import type { PriceRow, ShopStore } from "./shopPlan";
import type { StopChoice } from "./shopPlanTypes";
import { storeId, type StoresNote } from "./storesNote";
import { ownValue } from "./ownKeys";
import { tr } from "./i18n";

export { ROAD_FACTOR };

/** The id the planner uses for a chain candidate. */
export const candidateId = (ref: ChainRef): string => storeId(ref.name);

/** The planner's candidate stores and price rows of a Stores note, with the rows' original objects mapped to the chain-keyed ones. */
export interface ChainPlanData {
  stores: ShopStore[];
  /** The chains among the stores: candidate id to the chain they stand for. */
  chains: Map<string, ChainRef>;
  prices: PriceRow[];
  /** The price book rows as the planner reads them, by the row of the note. */
  rowMap: Map<PriceRow, PriceRow>;
  /** Chains whose search failed and that are no candidate (no prices of theirs known, or the region rule of D5 excludes them): the plan says "search failed" (D8). */
  searchFailed: string[];
  /** Ids of the candidates the user does not use: chains that are candidates only by rule (3) (#719). */
  outOfUse: string[];
  /** The place of the Stores note (coordinates at 2 decimals) and its text: the start and end of the tour; undefined without them (the plan then has no route). */
  home?: LatLng;
  homeText?: string;
}

/** What the caller knows beyond the Stores note: the chains' notes' headers (the price market of a chain) and the result of earlier store searches. */
export interface CandidateContext {
  headers?: Readonly<Record<string, CatalogHeader | undefined>>;
  searches?: Readonly<Record<string, SearchState | undefined>>;
  /** Today's day: a note of a chain that needs a market and has no stop in use carries rule (3) only for `NOTE_DAYS` days after its last fetch; without it the age is not checked. */
  today?: string;
}

/** How long a note of a chain that needs a market (and has no used stop) keeps the chain a candidate by rule (3): the plugin cannot fetch for it without a market, so the note only gets older (an Engineer choice, D8). */
export const NOTE_DAYS = 14;

/**
 * Does the chain's note carry candidacy by rule (3): it is a note of a fetch of the chain proper (not the reference fetch's, which says nothing about a store near
 * the user) and, when today is known, the last fetch is at most `NOTE_DAYS` old.
 */
export function carriesCandidacy(h: CatalogHeader | undefined, today?: string): boolean {
  if (!h || h.reference) return false;
  const day = h.fetched?.slice(0, 10);
  return today === undefined || (!!day && addDays(day, NOTE_DAYS) >= today);
}

/** Is the chain out for the plan: it has stops and none of them is used. */
const outOfUse = (keyer: ChainKeyer, ref: ChainRef): boolean => {
  const c = keyer.chains.get(ref.id);
  return !!c && c.used === 0;
};

/** The used stops of each chain by chain id, in table order. */
function usedStops(storesText: string): Map<string, Stop[]> {
  const place = placeOfText(storesText);
  const out = new Map<string, Stop[]>();
  for (const { stop } of planStops(storesText).stops) {
    const id = stopChainId(stop);
    if (!id || !isUsed(stop, place)) continue;
    out.set(id, [...(out.get(id) ?? []), stop]);
  }
  return out;
}

/** The prices come from the market in the head of the chain's note; when the route goes to another stop, the market's name (ADR 0012 D8: "prices of store X, route to store Y"). */
function differingMarket(
  stop: Stop | undefined,
  market: string | undefined,
  names: ReadonlyMap<string, string>,
  chainName: string,
): { priceMarket?: string } {
  if (!stop || !market || stop.lat === undefined || stop.id === market) return {};
  // A market whose row is not in the table (any more) is named by its chain ("prices of another Penny branch"), never by its id.
  return { priceMarket: names.get(market) ?? tr("shopPlanMarketOther", { chain: chainName }) };
}

/** The planner's candidate for a chain: its id and name, the stop it chose (position, name, address), the `yes` mark and the hand or straight-line distance. */
function chainStore(
  chain: ChainRef,
  at: {
    used: Map<string, Stop[]>;
    place: Place;
    km: Map<string, number>;
    names: ReadonlyMap<string, string>;
    ctx: CandidateContext;
  },
): ShopStore {
  const own = at.km.get(chain.id);
  const mine = at.used.get(chain.id) ?? [];
  const market = (at.ctx.headers ? ownValue(at.ctx.headers, chain.id) : undefined)?.market;
  const stop = chooseStop(mine, at.place.coords, market);
  const choices = placedStops(mine, at.place.coords).map((c): StopChoice => ({
    at: { lat: c.lat, lng: c.lng },
    stop: { name: c.name || chain.name, ...(c.address ? { address: c.address } : {}) },
    ...(ownId(c.id, chain.id) ? { id: c.id } : {}),
    ...(market && c.id === market ? { market: true as const } : {}),
    ...differingMarket(c, market, at.names, chain.name),
  }));
  const named = stop
    ? { name: stop.name || chain.name, ...(stop.address ? { address: stop.address } : {}) }
    : undefined;
  return {
    id: candidateId(chain),
    name: chain.name,
    chain: chain.id,
    ...(own !== undefined ? { km: own } : {}),
    ...(stop && stop.lat !== undefined && stop.lng !== undefined ? { at: { lat: stop.lat, lng: stop.lng } } : {}),
    ...(named ? { stop: named } : {}),
    ...(stop && ownId(stop.id, chain.id) ? { stopId: stop.id } : {}),
    ...(choices.length > 1 ? { stops: choices } : {}),
    ...(chain.chain?.fullRange ? { fullRange: true as const } : {}),
    ...differingMarket(stop, market, at.names, chain.name),
  };
}

/** The price book rows with the Store cell read as the chain's candidate id, and the map from the note's rows. */
function chainPrices(note: StoresNote, keyer: ChainKeyer): Pick<ChainPlanData, "rowMap" | "prices"> {
  const rowMap = new Map<PriceRow, PriceRow>();
  const prices: PriceRow[] = [];
  for (const e of note.prices) {
    if (!e.row) continue;
    const ref = keyer.refOf(e.fields.store);
    const row = ref ? { ...e.row, store: candidateId(ref) } : e.row;
    rowMap.set(e.row, row);
    prices.push(row);
  }
  return { rowMap, prices };
}

/**
 * Rule (3) for a chain with no used stop. A chain without a market (Aldi) by `chainWide`, no note needed; a chain that needs a market by a failed search and a note
 * of its own fetch that is not too old. Never a chain the user switched off, never one the region rule excludes. One function for the plan's candidates and for the cause shown beside a
 * choice by hand that names a chain that is none (src/pinCauses.ts).
 */
export function candidateByRuleThree(
  keyer: ChainKeyer,
  id: string,
  at: { place: Place; input: boolean; ctx: CandidateContext },
): boolean {
  const built = chainOf(id);
  if (!built || regionExcludes(id, at.place) || switchedOff(keyer, built.id)) return false;
  const state = at.ctx.searches?.[id];
  if (!built.needsMarket) return chainWide(built, state, at.place, at.input, ownNote(at.ctx.headers?.[id]));
  return state === "failed" && carriesCandidacy(at.ctx.headers?.[id], at.ctx.today);
}

export function chainPlanData(
  note: StoresNote,
  keyer: ChainKeyer,
  storesText: string,
  base: { stores: ShopStore[]; prices: PriceRow[] },
  ctx: CandidateContext = {},
): ChainPlanData {
  const place = placeOfText(storesText);
  const used = usedStops(storesText);
  const names = new Map(
    planStops(storesText).stops.flatMap(({ stop }) => (stop.id && stop.name ? [[stop.id, stop.name] as const] : [])),
  );
  const order: ({ hand: ShopStore } | { chain: ChainRef })[] = [];
  const chains = new Map<string, ChainRef>();
  const seen = new Set<string>();
  const km = new Map<string, number>();
  const outOfUseIds: string[] = [];
  // A chain takes the place of the first store that names it, so the order of the stores stays the note's.
  const add = (ref: ChainRef): void => {
    if (chains.has(candidateId(ref))) return;
    chains.set(candidateId(ref), ref);
    order.push({ chain: ref });
  };
  for (const s of base.stores) {
    const ref = keyer.refOf(s.name);
    if (!ref) {
      if (!seen.has(s.id)) order.push({ hand: s });
      seen.add(s.id);
      continue;
    }
    // Candidate rule (3): a chain whose stops are all out of use, or that has none, stays when its search could not run (`failed`, which includes an incomplete one that
    // found nothing) and the region rule does not exclude it; a search that ran completely and found nothing, or the region rule, drops it.
    const state = ctx.searches ? ownValue(ctx.searches, ref.id) : undefined;
    const kept = state === "failed" && !regionExcludes(ref.id, place) && !switchedOff(keyer, ref.id);
    if (outOfUse(keyer, ref) && !kept) continue;
    if (!keyer.chains.has(ref.id) && (state === "none" || regionExcludes(ref.id, place))) continue;
    if (s.km !== undefined) km.set(ref.id, Math.min(km.get(ref.id) ?? Infinity, s.km));
    if (outOfUse(keyer, ref) && !chains.has(candidateId(ref))) outOfUseIds.push(candidateId(ref));
    add(ref);
  }
  // Rule (3) for a chain with no used stop (`candidateByRuleThree`).
  const input = !needsInput(storesText);
  const byRuleThree = (id: string): boolean => candidateByRuleThree(keyer, id, { place, input, ctx });
  // Chains in use come in the note's order; chains that are candidates only by rule (3) come after them in the order of the chain list, whether the note has rows
  // of them or not, so that removing the rows of earlier places (src/storesPrune.ts) never changes the order of the candidates.
  for (const [, c] of keyer.chains) if (c.used > 0) add(c);
  for (const built of CHAINS) {
    if (chains.has(candidateId(built)) || !byRuleThree(built.id)) continue;
    outOfUseIds.push(candidateId(built));
    add({ id: built.id, name: built.name, chain: built });
  }
  const stores = order.map((x) => ("hand" in x ? x.hand : chainStore(x.chain, { used, place, km, names, ctx })));
  // A failed search of a chain that ends up no candidate (no prices known, or the region rule) is named, so the plan never drops it silently.
  const failed: string[] = [];
  for (const [id, state] of Object.entries(ctx.searches ?? {})) {
    const built = state === "failed" ? chainOf(id) : undefined;
    if (built && !chains.has(candidateId(built)) && !failed.includes(built.name) && !switchedOff(keyer, built.id))
      failed.push(built.name);
  }
  const { rowMap, prices } = chainPrices(note, keyer);
  return {
    stores,
    chains,
    prices,
    rowMap,
    searchFailed: failed,
    outOfUse: outOfUseIds,
    ...(place.coords ? { home: place.coords } : {}),
    ...(place.text ? { homeText: place.text } : {}),
  };
}
