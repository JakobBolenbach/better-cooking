// Cheapest shopping basket (issue #238, ADR 0012: not wired into the UI yet). Pure functions, no Obsidian, no network.
// Given items, candidate stores, prices and an optional home, it tries every subset of up to maxStores stores, sends each item to its
// cheapest store of the subset, adds the cost of the tour (Held-Karp, round trip from home) and a fixed cost per store, and ranks the plans.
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
  /** EUR for the needed amount. */
  price: number;
  brand?: string;
  appOnly?: boolean;
  label?: string;
}
export interface ShopOptions {
  costPerKm?: number;
  costPerStore?: number;
  maxStores?: number;
  /** Factor from air line to road distance. */
  detour?: number;
  /** "same": an item with a brand only takes prices of that brand (case-insensitive containment). */
  brand?: "any" | "same";
  /** false: prices marked appOnly are ignored. */
  useAppOnly?: boolean;
  /** EUR added per missing item to the total. Missing items always rank a plan behind plans with fewer missing items. */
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
  storeCost: number;
  /** missingPenalty times the number of missing items (0 without a penalty). */
  missingCost: number;
  total: number;
  /** Keys of items that no store of the plan sells. */
  missing: string[];
  /** false: home or a store position is unknown; that part counts 0 km. */
  routeKnown: boolean;
  /** Best 1-store total minus this total; null for the 1-store plan itself, without a 1-store plan or when the missing items differ. */
  saving: number | null;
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
const EARTH_KM = 6371.0088;
const EPS = 1e-9;

const DEFAULTS = {
  costPerKm: 0.3,
  costPerStore: 2,
  maxStores: 3,
  detour: 1.3,
  brand: "any",
  useAppOnly: true,
} as const;
type Resolved = Required<Omit<ShopOptions, "missingPenalty">> & { missingPenalty?: number };
const resolve = (o: ShopOptions = {}): Resolved => ({ ...DEFAULTS, ...o });

type Point = { lat: number; lon: number };

/** Air-line distance in km (haversine). */
export function haversineKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Does a price qualify for the item under the brand and app options? */
function eligible(item: ShopItem, p: ShopPrice, o: Resolved): boolean {
  if (!Number.isFinite(p.price) || p.price < 0) return false;
  if (p.appOnly && !o.useAppOnly) return false;
  if (o.brand === "same" && item.brand?.trim()) {
    const want = item.brand.trim().toLowerCase();
    const have = (p.brand ?? "").trim().toLowerCase();
    return have !== "" && (have.includes(want) || want.includes(have));
  }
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
  const d = (a: Point, b: Point) => haversineKm(a, b) * detour;
  const size = 1 << n;
  const dp = new Float64Array(size * n).fill(Infinity);
  const parent = new Int8Array(size * n).fill(-1);
  if (home) {
    for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = d(home, located[j]);
    for (let mask = 1; mask < size; mask++)
      for (let last = 0; last < n; last++) {
        const cur = dp[mask * n + last];
        if (!(mask & (1 << last)) || cur === Infinity) continue;
        for (let nx = 0; nx < n; nx++) {
          if (mask & (1 << nx)) continue;
          const nm = mask | (1 << nx);
          const v = cur + d(located[last], located[nx]);
          if (v < dp[nm * n + nx] - EPS) {
            dp[nm * n + nx] = v;
            parent[nm * n + nx] = last;
          }
        }
      }
  }
  /** Shortest tour over a mask of located stores: km and the order (indices into `located`). */
  return (mask: number): { km: number; order: number[] } => {
    if (!home || mask === 0) return { km: 0, order: [] };
    let bestLast = -1;
    let km = Infinity;
    for (let j = 0; j < n; j++) {
      if (!(mask & (1 << j))) continue;
      const v = dp[mask * n + j] + d(located[j], home);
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

/** Better = fewer missing items, then a lower total; equal plans keep the earlier one (fewer stores, then store order). */
const better = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || a.missing.length < b.missing.length || (a.missing.length === b.missing.length && a.total < b.total - EPS);

/** Plans for every store subset up to maxStores; returns the best overall and per store count. */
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
  const maxStores = Math.max(1, Math.min(Math.floor(o.maxStores), stores.length));
  const located = stores.flatMap((s, i) => (s.at ? [i] : []));
  const tour = tours(
    home,
    located.map((i) => stores[i].at as Point),
    o.detour,
  );
  const offers = items.map((it) => {
    const per = cheapestPerStore(it, prices, o);
    return stores.map((s) => per.get(s.id));
  });
  const byStoreCount: (ShopPlan | null)[] = Array.from({ length: maxStores }, () => null);
  if (items.length === 0 || stores.length === 0) return { best: null, byStoreCount, ignoredStores };

  for (let k = 1; k <= maxStores; k++) {
    for (const subset of combinations(stores.length, k)) {
      const plan = buildPlan(items, stores, offers, subset, located, tour, home, o);
      if (plan && better(plan, byStoreCount[k - 1])) byStoreCount[k - 1] = plan;
    }
  }
  let best: ShopPlan | null = null;
  for (const p of byStoreCount) if (p && better(p, best)) best = p;
  const one = byStoreCount[0];
  for (const p of byStoreCount) {
    if (p && one && p !== one && p.missing.length === one.missing.length) p.saving = round(one.total - p.total);
  }
  return { best, byStoreCount, ignoredStores };
}

/** One plan for a store subset; null when a store of the subset gets no item (the smaller subset covers that case). */
function buildPlan(
  items: ShopItem[],
  stores: ShopStore[],
  offers: (ShopPrice | undefined)[][],
  subset: number[],
  located: number[],
  tour: ReturnType<typeof tours>,
  home: Point | undefined,
  o: Resolved,
): ShopPlan | null {
  const lines = subset.map((): PlanLine[] => []);
  const missing: string[] = [];
  items.forEach((it, ii) => {
    let pick = -1;
    subset.forEach((si, pos) => {
      const p = offers[ii][si];
      if (p && (pick < 0 || p.price < (offers[ii][subset[pick]] as ShopPrice).price - EPS)) pick = pos;
    });
    if (pick < 0) return void missing.push(it.key);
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

  let mask = 0;
  const locPos = new Map(located.map((si, li) => [si, li]));
  for (const si of subset) if (locPos.has(si)) mask |= 1 << (locPos.get(si) as number);
  const { km, order } = tour(mask);
  const routeKnown = !!home && subset.every((si) => locPos.has(si));
  const visit = order.map((li) => subset.indexOf(located[li]));
  const rest = subset.map((_, pos) => pos).filter((pos) => !visit.includes(pos));
  const planStores: PlanStore[] = [...visit, ...rest].map((pos) => {
    const sum = round(lines[pos].reduce((s, l) => s + l.price, 0));
    return { id: stores[subset[pos]].id, name: stores[subset[pos]].name, items: lines[pos], sum };
  });
  const priceSum = round(planStores.reduce((s, p) => s + p.sum, 0));
  const travelCost = round(km * o.costPerKm);
  const storeCost = round(subset.length * o.costPerStore);
  const missingCost = round(missing.length * (o.missingPenalty ?? 0));
  const total = round(priceSum + travelCost + storeCost + missingCost);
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
  };
}
