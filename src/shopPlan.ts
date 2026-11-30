// Cheapest shopping basket (issue #238, ADR 0012: not wired into the UI yet). Pure functions, no Obsidian, no network.
// Given items, candidate stores, prices and an optional home, it tries every subset of up to maxStores stores, sends each item to its
// cheapest store of the subset, adds the cost of the tour (Held-Karp, round trip from home), a cost per extra store and a cost for items
// the subset does not sell, and ranks the plans by that total. Pack prices become prices for the needed amount in src/shopAmount.ts.
// Limits: at most MAX_STORES (8) candidate stores (more are cut off, the caller pre-filters by distance) and about 60 items.
// Tested in tests/shopPlan.test.ts.

export interface ShopItem {
  /** Ingredient key (ingredientKey), the same key as in the prices. */
  key: string;
  name: string;
  brand?: string;
}
export interface ShopStore {
  id: string;
  name: string;
  at?: { lat: number; lon: number };
}
export interface ShopPrice {
  item: string;
  store: string;
  /** EUR for the amount the list needs, not the shelf price of one pack: use priceForAmount (src/shopAmount.ts) to get there. */
  price: number;
  brand?: string;
  appOnly?: boolean;
  label?: string;
}
export interface ShopOptions {
  /** EUR per km; default 0.30. */
  costPerKm?: number;
  /** EUR for every store after the first; default 2. */
  costPerStore?: number;
  /** 1 to 8; default 3. */
  maxStores?: number;
  /** Factor from air line to road distance, at least 1; default 1.3. */
  detour?: number;
  /** "same": an item with a brand only takes prices whose brand has the same words (see sameBrand); a price without brand never matches then. Default "any". */
  brand?: "any" | "same";
  /** false: prices marked appOnly are ignored. Default true. */
  useAppOnly?: boolean;
  /** EUR counted per missing item. Default: the item's cheapest known price anywhere, or DEFAULT_MISSING_COST when nobody sells it. */
  missingPenalty?: number;
}

export interface PlanLine {
  key: string;
  name: string;
  price: number;
  brand?: string;
  label?: string;
  appOnly?: boolean;
}
export interface PlanStore {
  id: string;
  name: string;
  items: PlanLine[];
  sum: number;
}
export interface ShopPlan {
  /** Stores in driving order (from home), then the stores without known position. */
  stores: PlanStore[];
  priceSum: number;
  km: number;
  travelCost: number;
  /** (stores - 1) times costPerStore. */
  storeCost: number;
  /** What the missing items are counted at (see missingPenalty); part of total. */
  missingCost: number;
  total: number;
  /** Keys of items that no store of the plan sells (listed here, not hidden by the total). */
  missing: string[];
  /** false: home or a store position is unknown; unknown legs are estimated (see planShopping), without any position km is 0. */
  routeKnown: boolean;
  /** Best 1-store total minus this total (0 for the 1-store plan, negative when it is worse); null without a 1-store plan. */
  saving: number | null;
  /** Total of the best plan with one store fewer minus this total; null for the 1-store plan or when that plan does not exist. */
  savingVsFewer: number | null;
}
export interface ShopResult {
  best: ShopPlan | null;
  /** Index 0 = best plan with 1 store, index 1 = with 2 stores, ... (null when no plan with that count exists). */
  byStoreCount: (ShopPlan | null)[];
  /** The stores given beyond MAX_STORES and ignored. */
  ignoredStores: string[];
}
export interface BestOffer {
  item: string;
  store: string;
  price: number;
  brand?: string;
  label?: string;
  appOnly?: boolean;
}

export const MAX_STORES = 8;
/** Counted for a missing item that nobody sells. */
export const DEFAULT_MISSING_COST = 2;
const EARTH_KM = 6371.0088;
const EPS = 1e-9;

type Resolved = Required<Omit<ShopOptions, "missingPenalty">> & { missingPenalty?: number };
const num = (v: unknown, def: number, min: number, max = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : def;

/** Options with defaults; undefined, NaN and out-of-range values fall back to the default. */
function resolve(o: ShopOptions = {}): Resolved {
  return {
    costPerKm: num(o.costPerKm, 0.3, 0),
    costPerStore: num(o.costPerStore, 2, 0),
    maxStores: Math.floor(num(o.maxStores, 3, 1, MAX_STORES)),
    detour: num(o.detour, 1.3, 1),
    brand: o.brand === "same" ? "same" : "any",
    useAppOnly: typeof o.useAppOnly === "boolean" ? o.useAppOnly : true,
    missingPenalty: o.missingPenalty === undefined ? undefined : num(o.missingPenalty, NaN, 0) || undefined,
  };
}

type Point = { lat: number; lon: number };

/** Air-line distance in km (haversine). */
export function haversineKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const brandWords = (s: string): string =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Same brand: equal word sequences after NFKC, lower case and removing punctuation ("Ja!" is "ja", but not "Ja! Natürlich"). */
export const sameBrand = (wanted: string, have: string): boolean => {
  const w = brandWords(wanted);
  return w !== "" && w === brandWords(have);
};

/** Does a price qualify for the item under the brand and app options? */
function eligible(item: ShopItem, p: ShopPrice, o: Resolved): boolean {
  if (!Number.isFinite(p.price) || p.price < 0) return false;
  if (p.appOnly && !o.useAppOnly) return false;
  if (o.brand === "same" && item.brand && brandWords(item.brand) !== "") return sameBrand(item.brand, p.brand ?? "");
  return true;
}

/** Cheapest qualifying price of an item per store (first one wins on a tie). */
function cheapestPerStore(item: ShopItem, prices: ShopPrice[], o: Resolved): Map<string, ShopPrice> {
  const best = new Map<string, ShopPrice>();
  for (const p of prices) {
    if (p.item !== item.key || !eligible(item, p, o)) continue;
    const cur = best.get(p.store);
    if (!cur || p.price < cur.price) best.set(p.store, p);
  }
  return best;
}

/** The cheapest offer for every item regardless of route and number of stores (null: nobody sells it). */
export function bestOffers(items: ShopItem[], prices: ShopPrice[], options: ShopOptions = {}): (BestOffer | null)[] {
  const o = resolve(options);
  return items.map((item) => {
    let best: ShopPrice | null = null;
    for (const p of cheapestPerStore(item, prices, o).values()) if (!best || p.price < best.price - EPS) best = p;
    return (
      best && {
        item: item.key,
        store: best.store,
        price: best.price,
        brand: best.brand,
        label: best.label,
        appOnly: best.appOnly,
      }
    );
  });
}

/** Held-Karp over the located stores: shortest round trip home -> subset -> home (km already with detour). */
function tours(home: Point | undefined, located: Point[], detour: number) {
  const n = located.length;
  const pts = home ? [home, ...located] : located;
  const dist = pts.map((a) => pts.map((b) => haversineKm(a, b) * detour)); // index 0 = home
  const size = 1 << n;
  const dp = new Float64Array(size * n).fill(Infinity);
  const parent = new Int8Array(size * n).fill(-1);
  if (home) {
    for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = dist[0][j + 1];
    for (let mask = 1; mask < size; mask++)
      for (let last = 0; last < n; last++) {
        const cur = dp[mask * n + last];
        if (!(mask & (1 << last)) || cur === Infinity) continue;
        for (let nx = 0; nx < n; nx++) {
          if (mask & (1 << nx)) continue;
          const nm = mask | (1 << nx);
          const v = cur + dist[last + 1][nx + 1];
          if (v < dp[nm * n + nx] - EPS) {
            dp[nm * n + nx] = v;
            parent[nm * n + nx] = last;
          }
        }
      }
  }
  /** Shortest tour over a mask of located stores: km and the order (indices into `located`). */
  const tour = (mask: number): { km: number; order: number[] } => {
    if (!home || mask === 0) return { km: 0, order: [] };
    let bestLast = -1;
    let km = Infinity;
    for (let j = 0; j < n; j++) {
      if (!(mask & (1 << j))) continue;
      const v = dp[mask * n + j] + dist[j + 1][0];
      if (v < km - EPS) {
        km = v;
        bestLast = j;
      }
    }
    const order: number[] = [];
    for (let m = mask, j = bestLast; j >= 0;) {
      order.unshift(j);
      const p = parent[m * n + j];
      m &= ~(1 << j);
      j = p;
    }
    return { km, order };
  };
  const avgLeg = home && n > 0 ? dist[0].slice(1).reduce((s, v) => s + v, 0) / n : 0;
  return { tour, avgLeg };
}

/** All index lists of size k in lexical order (so ties resolve by store order). */
function* combinations(n: number, k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = from; i <= n - (k - acc.length); i++) yield* combinations(n, k, i + 1, [...acc, i]);
}

const round = (x: number) => Math.round(x * 1e6) / 1e6;

/** Better = a lower total; on equal totals fewer missing items; otherwise the earlier plan stays (fewer stores, then store order). */
const better = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || a.total < b.total - EPS || (Math.abs(a.total - b.total) <= EPS && a.missing.length < b.missing.length);

interface Context {
  items: ShopItem[];
  stores: ShopStore[];
  offers: (ShopPrice | undefined)[][];
  /** Cost counted when an item is missing. */
  missingUnit: number[];
  locPos: Map<number, number>;
  tours: ReturnType<typeof tours>;
  home: Point | undefined;
  o: Resolved;
}

/**
 * Plans for every store subset up to maxStores; returns the best overall (lowest total) and the best per store count.
 * Route: with a home, located stores are visited on the shortest round trip. A store without position is estimated at the average
 * home-to-store distance of the located stores, there and back (2 x average x detour km). Without a home or without any located
 * store, km is 0 for every plan, so no plan wins by lacking data. routeKnown is false for every plan that needed an estimate or a 0.
 */
export function planShopping(
  items: ShopItem[],
  storesIn: ShopStore[],
  prices: ShopPrice[],
  home?: Point,
  options: ShopOptions = {},
): ShopResult {
  const o = resolve(options);
  const stores = storesIn.slice(0, MAX_STORES);
  const ignoredStores = storesIn.slice(MAX_STORES).map((s) => s.id);
  const maxStores = Math.max(1, Math.min(o.maxStores, stores.length));
  const located = stores.flatMap((s, i) => (s.at ? [i] : []));
  const byStoreCount: (ShopPlan | null)[] = Array.from({ length: maxStores }, () => null);
  if (items.length === 0 || stores.length === 0) return { best: null, byStoreCount, ignoredStores };

  const cheapest = items.map((it) => cheapestPerStore(it, prices, o));
  const ctx: Context = {
    items,
    stores,
    offers: cheapest.map((per) => stores.map((s) => per.get(s.id))),
    missingUnit: cheapest.map(
      (per) =>
        o.missingPenalty ?? (per.size ? Math.min(...[...per.values()].map((p) => p.price)) : DEFAULT_MISSING_COST),
    ),
    locPos: new Map(located.map((si, li) => [si, li])),
    tours: tours(
      home,
      located.map((i) => stores[i].at as Point),
      o.detour,
    ),
    home,
    o,
  };
  for (let k = 1; k <= maxStores; k++) {
    for (const subset of combinations(stores.length, k)) {
      const plan = buildPlan(ctx, subset);
      if (plan && better(plan, byStoreCount[k - 1])) byStoreCount[k - 1] = plan;
    }
  }
  let best: ShopPlan | null = null;
  for (const p of byStoreCount) if (p && better(p, best)) best = p;
  byStoreCount.forEach((p, i) => {
    if (!p) return;
    if (byStoreCount[0]) p.saving = round(byStoreCount[0].total - p.total);
    const fewer = i > 0 ? byStoreCount[i - 1] : null;
    if (fewer) p.savingVsFewer = round(fewer.total - p.total);
  });
  return { best, byStoreCount, ignoredStores };
}

/** One plan for a store subset; null when a store of the subset gets no item (the smaller subset covers that case). */
function buildPlan(ctx: Context, subset: number[]): ShopPlan | null {
  const { items, stores, offers, o } = ctx;
  const lines = subset.map((): PlanLine[] => []);
  const missingIdx: number[] = [];
  items.forEach((it, ii) => {
    let pick = -1;
    subset.forEach((si, pos) => {
      const p = offers[ii][si];
      if (p && (pick < 0 || p.price < (offers[ii][subset[pick]] as ShopPrice).price - EPS)) pick = pos;
    });
    if (pick < 0) return void missingIdx.push(ii);
    const p = offers[ii][subset[pick]] as ShopPrice;
    lines[pick].push({
      key: it.key,
      name: it.name,
      price: p.price,
      brand: p.brand,
      label: p.label,
      appOnly: p.appOnly,
    });
  });
  if (lines.some((l) => l.length === 0)) return null;

  const loc = subset.filter((si) => ctx.locPos.has(si));
  const mask = loc.reduce((m, si) => m | (1 << (ctx.locPos.get(si) as number)), 0);
  const { km: tourKm, order } = ctx.tours.tour(mask);
  const unlocated = subset.length - loc.length;
  const haveAnyPosition = !!ctx.home && ctx.locPos.size > 0;
  const km = haveAnyPosition ? tourKm + unlocated * 2 * ctx.tours.avgLeg : 0;
  const visit = order.map((li) => subset.findIndex((si) => ctx.locPos.get(si) === li));
  const rest = subset.map((_, pos) => pos).filter((pos) => !visit.includes(pos));
  const planStores: PlanStore[] = [...visit, ...rest].map((pos) => {
    const sum = round(lines[pos].reduce((s, l) => s + l.price, 0));
    return { id: stores[subset[pos]].id, name: stores[subset[pos]].name, items: lines[pos], sum };
  });
  const priceSum = round(planStores.reduce((s, p) => s + p.sum, 0));
  const travelCost = round(km * o.costPerKm);
  const storeCost = round((subset.length - 1) * o.costPerStore);
  const missingCost = round(missingIdx.reduce((s, ii) => s + ctx.missingUnit[ii], 0));
  const total = round(priceSum + travelCost + storeCost + missingCost);
  const missing = missingIdx.map((ii) => items[ii].key);
  const routeKnown = !!ctx.home && unlocated === 0;
  return {
    stores: planStores,
    priceSum,
    km: round(km),
    travelCost,
    storeCost,
    missingCost,
    total,
    missing,
    routeKnown,
    saving: null,
    savingVsFewer: null,
  };
}
