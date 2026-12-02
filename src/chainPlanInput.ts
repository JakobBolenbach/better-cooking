// The planner's stores and price rows, keyed by chain (issue #327, #337, ADR 0012 D8). The planner gets one candidate per chain by the candidate rule
// (src/chainCandidates.ts): the chain's id is `storeId(<display name>)`, its stop the one it chose (position, name and address for the tour and the link;
// no position: not on the route), its `km` a hand `- Distance:` line of a legacy store section of that chain (the shortest), else the straight line from
// the place to the nearest used stop with coordinates times the road factor (rounded to 0.1 km; used when the plan has no place). A store that no stop
// and no section ties to a chain stays as it is (hand-only, a plan candidate through the price book). A chain whose stops are all `no`, or `auto` outside
// the radius, is no candidate and its rows are inert. Hand price rows whose Store cell names a stop, a legacy store or a
// chain are read as that chain's rows; nothing in the note is rewritten. Pure, no Obsidian. Tested in tests/chainPlanInput.test.ts.

import type { ChainKeyer, ChainRef } from "./chainKeys";
import { chooseStop, regionExcludes, type SearchState } from "./chainCandidates";
import { chainOf } from "./chains";
import { ROAD_FACTOR } from "./geoRoute";
import type { LatLng } from "./geo";
import type { CatalogHeader } from "./priceCatalog";
import { distanceKm } from "./stopGeo";
import type { Stop } from "./stops";
import { planStops } from "./stopsPlan";
import { isUsed, placeOfText } from "./chainUse";
import type { Place } from "./storesPlace";
import type { PriceRow, ShopStore } from "./shopPlan";
import { storeId, type StoresNote } from "./storesNote";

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
  /** The place of the Stores note (coordinates at 2 decimals) and its text: the start and end of the tour; undefined without them (the plan then has no route). */
  home?: LatLng;
  homeText?: string;
}

/** What the caller knows beyond the Stores note: the chains' notes' headers (the price market of a chain) and the result of earlier store searches. */
export interface CandidateContext {
  headers?: Readonly<Record<string, CatalogHeader | undefined>>;
  searches?: Readonly<Record<string, SearchState | undefined>>;
}

/** The nearest used stop of each chain, one way in km on the road (straight line times 1.3). */
function stopKm(storesText: string, keyer: ChainKeyer): Map<string, number> {
  const place = placeOfText(storesText);
  const out = new Map<string, number>();
  if (!place.coords) return out;
  for (const { stop } of planStops(storesText).stops) {
    const ref = stop.name ? keyer.refOf(stop.name) : undefined;
    if (!ref || stop.lat === undefined || stop.lng === undefined || !isUsed(stop, place)) continue;
    const km = Math.round(distanceKm(place.coords, { lat: stop.lat, lng: stop.lng }) * ROAD_FACTOR * 10) / 10;
    out.set(ref.id, Math.min(out.get(ref.id) ?? Infinity, km));
  }
  return out;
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
    if (!stop.chainId || !isUsed(stop, place)) continue;
    const id = (chainOf(stop.chainId) ?? chainOf(stop.chain))?.id ?? stop.chainId;
    out.set(id, [...(out.get(id) ?? []), stop]);
  }
  return out;
}

/** The planner's candidate for a chain: its id and name, the stop it chose (position, name, address), the `yes` mark and the hand or straight-line distance. */
function chainStore(
  chain: ChainRef,
  at: {
    used: Map<string, Stop[]>;
    place: Place;
    km: Map<string, number>;
    distances: Map<string, number>;
    ctx: CandidateContext;
  },
): ShopStore {
  const own = at.km.get(chain.id) ?? at.distances.get(chain.id);
  const mine = at.used.get(chain.id) ?? [];
  const stop = chooseStop(mine, at.place.coords, at.ctx.headers?.[chain.id]?.market);
  const named = stop
    ? { name: stop.name || chain.name, ...(stop.address ? { address: stop.address } : {}) }
    : undefined;
  return {
    id: candidateId(chain),
    name: chain.name,
    ...(own !== undefined ? { km: own } : {}),
    ...(stop && stop.lat !== undefined && stop.lng !== undefined ? { at: { lat: stop.lat, lng: stop.lng } } : {}),
    ...(named ? { stop: named } : {}),
    ...(mine.some((m) => m.use === "yes") ? { ja: true } : {}),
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

export function chainPlanData(
  note: StoresNote,
  keyer: ChainKeyer,
  storesText: string,
  base: { stores: ShopStore[]; prices: PriceRow[] },
  ctx: CandidateContext = {},
): ChainPlanData {
  const distances = stopKm(storesText, keyer);
  const place = placeOfText(storesText);
  const used = usedStops(storesText);
  const order: ({ hand: ShopStore } | { chain: ChainRef })[] = [];
  const chains = new Map<string, ChainRef>();
  const seen = new Set<string>();
  const km = new Map<string, number>();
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
    if (outOfUse(keyer, ref)) continue;
    // Candidate rule (3): a chain without any stop whose search is known to have found nothing, or that the region rule excludes, is none.
    if (!keyer.chains.has(ref.id) && (ctx.searches?.[ref.id] === "none" || regionExcludes(ref.id, place))) continue;
    if (s.km !== undefined) km.set(ref.id, Math.min(km.get(ref.id) ?? Infinity, s.km));
    add(ref);
  }
  for (const [, c] of keyer.chains) if (c.used > 0) add(c);
  const stores = order.map((x) => ("hand" in x ? x.hand : chainStore(x.chain, { used, place, km, distances, ctx })));
  const { rowMap, prices } = chainPrices(note, keyer);
  return {
    stores,
    chains,
    prices,
    rowMap,
    ...(place.coords ? { home: place.coords } : {}),
    ...(place.text ? { homeText: place.text } : {}),
  };
}
