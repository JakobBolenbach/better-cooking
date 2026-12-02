// The planner's stores and price rows, keyed by chain (issue #327, ADR 0012 D8). Until the planner itself is rebuilt around tours (the next PR),
// the planner gets one candidate per chain: the chain's id is `storeId(<display name>)`, its distance a hand `- Distance:` line of a legacy store
// section of that chain (the shortest), else the straight line from the place to the nearest used stop with coordinates times the road factor 1.3
// (rounded to 0.1 km). A store that no stop and no section ties to a chain stays as it is (hand-only, a plan candidate through the price book).
// A chain whose stops are all `no` is no candidate and its rows are inert. Hand price rows whose Store cell names a stop, a legacy store or a
// chain are read as that chain's rows; nothing in the note is rewritten. Pure, no Obsidian. Tested in tests/chainPlanInput.test.ts.

import type { ChainKeyer, ChainRef } from "./chainKeys";
import { distanceKm } from "./stopGeo";
import { planStops } from "./stopsPlan";
import { isUsed, placeOfText } from "./chainUse";
import type { PriceRow, ShopStore } from "./shopPlan";
import { storeId, type StoresNote } from "./storesNote";

/** How much longer the road is than the straight line (ADR 0012 D7, initial value). */
export const ROAD_FACTOR = 1.3;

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

export function chainPlanData(
  note: StoresNote,
  keyer: ChainKeyer,
  storesText: string,
  base: { stores: ShopStore[]; prices: PriceRow[] },
): ChainPlanData {
  const distances = stopKm(storesText, keyer);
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
    if (s.km !== undefined) km.set(ref.id, Math.min(km.get(ref.id) ?? Infinity, s.km));
    add(ref);
  }
  for (const [, c] of keyer.chains) if (c.used > 0) add(c);
  const stores = order.map((x): ShopStore => {
    if ("hand" in x) return x.hand;
    const own = km.get(x.chain.id) ?? distances.get(x.chain.id);
    return { id: candidateId(x.chain), name: x.chain.name, ...(own !== undefined ? { km: own } : {}) };
  });
  const rowMap = new Map<PriceRow, PriceRow>();
  const prices: PriceRow[] = [];
  for (const e of note.prices) {
    if (!e.row) continue;
    const ref = keyer.refOf(e.fields.store);
    const row = ref ? { ...e.row, store: candidateId(ref) } : e.row;
    rowMap.set(e.row, row);
    prices.push(row);
  }
  return { stores, chains, prices, rowMap };
}
