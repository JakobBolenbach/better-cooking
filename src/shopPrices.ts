// Prices of the shopping plan (issue #238, ADR 0012): which price is usable on a day, which is old, which brand matches.
// Pure functions, no Obsidian, no network, no clock: the day is always passed in. Used by src/shopPlan.ts.
// Tested in tests/shopPrices.test.ts.

export type PriceSource = "manual" | "receipt" | "flyer" | "retailer page";

export interface ShopPrice {
  /** Generic item name as ingredientKey reads it, the same key as the shopping items. */
  item: string;
  /** Store id. */
  store: string;
  /** EUR for the amount the list needs, not the shelf price of one pack: use priceForAmount (src/shopAmount.ts) to get there. */
  price: number;
  brand?: string;
  /** Start of an offer (ISO date, YYYY-MM-DD). With from or until set the price is an offer; both empty: a regular price. */
  from?: string;
  /** Last day of an offer (ISO date). */
  until?: string;
  /** Day the price was seen (ISO date). */
  seen?: string;
  source?: PriceSource;
  /** Price only with the store's app. */
  appOnly?: boolean;
  label?: string;
}

/** The settings of the plan; the defaults are the ones of ADR 0012. */
export interface ShopSettings {
  /** Most stores of a plan in the mode "at most"; 1 to MAX_STORES. */
  maxStores: number;
  /** EUR for every visited store after the first. */
  perStoreCost: number;
  /** EUR per km; the one-way distance of a store is doubled. */
  perKm: number;
  /** "same": an item with a brand only takes prices of the same brand. */
  brand: "any" | "same";
  includeAppOnly: boolean;
  /** A regular price seen more than this many days ago is marked old. */
  oldAfterDays: number;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  maxStores: 3,
  perStoreCost: 2,
  perKm: 0.3,
  brand: "any",
  includeAppOnly: true,
  oldAfterDays: 90,
};

/** Highest number of candidate stores that are tried as a set. */
export const MAX_STORES = 8;

const num = (v: unknown, def: number, min: number, max = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : def;

/** Settings with defaults; undefined, NaN and out-of-range values fall back to the default. */
export function resolveSettings(s: Partial<ShopSettings> = {}): ShopSettings {
  const d = DEFAULT_SHOP_SETTINGS;
  return {
    maxStores: Math.floor(num(s.maxStores, d.maxStores, 1, MAX_STORES)),
    perStoreCost: num(s.perStoreCost, d.perStoreCost, 0),
    perKm: num(s.perKm, d.perKm, 0),
    brand: s.brand === "same" ? "same" : "any",
    includeAppOnly: typeof s.includeAppOnly === "boolean" ? s.includeAppOnly : d.includeAppOnly,
    oldAfterDays: num(s.oldAfterDays, d.oldAfterDays, 0),
  };
}

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 of an ISO date (YYYY-MM-DD); null for anything else, also for 2026-02-30. */
export function isoDay(s: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === s ? Math.round(t / DAY_MS) : null;
}

/** Offer = a price with a start or an end. */
export const isOffer = (p: Pick<ShopPrice, "from" | "until">): boolean => !!(p.from || p.until);

/** Regular prices never expire; an offer counts only from..until. A date that cannot be read makes the offer unusable. */
export function priceUsable(p: ShopPrice, today: string): boolean {
  if (!isOffer(p)) return true;
  const now = isoDay(today);
  if (now === null) return false;
  if (p.from) {
    const f = isoDay(p.from);
    if (f === null || now < f) return false;
  }
  if (p.until) {
    const u = isoDay(p.until);
    if (u === null || now > u) return false;
  }
  return true;
}

/** A regular price seen more than oldAfterDays ago. Offers and prices without a readable day are never old. */
export function priceOld(p: ShopPrice, today: string, oldAfterDays: number): boolean {
  if (isOffer(p)) return false;
  const seen = isoDay(p.seen);
  const now = isoDay(today);
  return seen !== null && now !== null && now - seen > oldAfterDays;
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

export interface PriceWish {
  key: string;
  brand?: string;
}

/** Does a price qualify for the item on that day under the brand and app-only settings? */
export function eligible(item: PriceWish, p: ShopPrice, s: ShopSettings, today: string): boolean {
  if (p.item !== item.key || !Number.isFinite(p.price) || p.price < 0) return false;
  if (p.appOnly && !s.includeAppOnly) return false;
  if (!priceUsable(p, today)) return false;
  if (s.brand === "same" && item.brand && brandWords(item.brand) !== "") return sameBrand(item.brand, p.brand ?? "");
  return true;
}

/** Cheapest qualifying price of an item per store id (first one wins on a tie). */
export function cheapestPerStore(
  item: PriceWish,
  prices: ShopPrice[],
  s: ShopSettings,
  today: string,
): Map<string, ShopPrice> {
  const best = new Map<string, ShopPrice>();
  for (const p of prices) {
    if (!eligible(item, p, s, today)) continue;
    const cur = best.get(p.store);
    if (!cur || p.price < cur.price) best.set(p.store, p);
  }
  return best;
}
