// Prices of the shopping plan (issue #238, ADR 0012): a price-book row (PriceRow, price for its Amount) becomes a price for the
// amount the item needs (NeedPrice) when it is usable on a day (offers within from..until, app-only and brand settings).
// Pure functions, no Obsidian, no network, no clock: the day is always passed in. Used by src/shopPlan.ts.
// Tested in tests/shopPrices.test.ts.

import { parseDateInput } from "./dates";
import { EPS, cents } from "./money";
import { cheapestCover } from "./shopMixedPacks";
import { normalize } from "./ingredientWords";
import { priceNeed, packsForNeed, withTitledPack, type PricedNeed } from "./shopNeed";

export { priceForNeed, priceNeed, priceNeedAny, packsForNeed, type PricedNeed } from "./shopNeed";

export type PriceSource = "manual" | "receipt" | "flyer" | "retailer page";

/** One row of the price book: the price is for `amount`, not for what the list needs (see NeedPrice). */
export interface PriceRow {
  /** Generic item name as ingredientKey reads it, the same key as the shopping items. */
  item: string;
  /** Store id. */
  store: string;
  /** EUR for `amount`. */
  price: number;
  /** The Amount column: a pack ("500 g", "6") or loose goods ("per kg", "/kg", "je l"); empty: the price is for what the list needs. */
  amount?: string;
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
  /** The retailer's product this price is for (a fetched price, src/fetchedRows.ts): the plan names it. */
  product?: string;
  /** A struck-through "statt" price of an offer, kept as a regular price (never a UVP): the plan says "earlier price". */
  earlier?: boolean;
  /** The deposit of one pack, on top of the price (shown, never compared; the plan multiplies it by the packs). */
  deposit?: number;
  /** Which need of the key this fetched row was matched for (`needTag`): a list can hold fresh and tinned "Tomaten" as two items. Absent: every need of the key. */
  need?: string;
  /** The cheapest usable candidate the user's choice passed over at this store (a total for the need): the plan says what the choice costs. */
  cheaper?: { product: string; price: number };
  /** The AI rated this product as a poor match (`ai-no`); it was taken because no other candidate was usable. */
  aiNo?: boolean;
  /** The product is a substitute (src/productSubstitute.ts): the plan marks the price as an estimate. */
  substitute?: boolean;
  /** A copy of a general item's row for a more specific item: only used by a store that has no usable row of its own for the item. */
  fallback?: boolean;
}

/** The settings of the plan; the defaults are the ones of ADR 0012. */
export interface ShopSettings {
  /** Most stores of a plan in the mode "at most": a whole number from 1, no upper bound (more than there are candidates means no limit). */
  maxStores: number;
  /** EUR for every visited store after the first. */
  perStoreCost: number;
  /** EUR per km; the one-way distance of a store is doubled. */
  perKm: number;
  /** EUR a variant must save per extra store to be preselected (ADR 0016, owner decision P1 of 07.12.2026); 0: the cheapest variant. Never added to a total. */
  minSaving: number;
  /** "same": an item with a brand only takes prices of the same brand. */
  brand: "any" | "same";
  includeAppOnly: boolean;
  /** A regular price seen more than this many days ago is marked old. */
  oldAfterDays: number;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  maxStores: 3,
  perStoreCost: 0,
  perKm: 0.3,
  minSaving: 3,
  brand: "any",
  includeAppOnly: true,
  oldAfterDays: 90,
};

const num = (v: unknown, def: number, min: number, max = Infinity): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : def;

/** Settings with defaults; undefined, NaN and out-of-range values fall back to the default. */
export function resolveSettings(s: Partial<ShopSettings> = {}): ShopSettings {
  const d = DEFAULT_SHOP_SETTINGS;
  return {
    maxStores: Math.floor(num(s.maxStores, d.maxStores, 1)),
    perStoreCost: num(s.perStoreCost, d.perStoreCost, 0),
    perKm: num(s.perKm, d.perKm, 0),
    minSaving: num(s.minSaving, d.minSaving, 0),
    brand: s.brand === "same" ? "same" : "any",
    includeAppOnly: typeof s.includeAppOnly === "boolean" ? s.includeAppOnly : d.includeAppOnly,
    oldAfterDays: num(s.oldAfterDays, d.oldAfterDays, 0),
  };
}

/** One day number for dates: days since 1970-01-01 of a day as parseDateInput reads it; null for anything else. */
export function isoDay(s: string | undefined): number | null {
  const iso = s === undefined ? undefined : parseDateInput(s);
  if (!iso) return null;
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
}

/** Offer = a price with a start or an end. */
export const isOffer = (p: Pick<PriceRow, "from" | "until">): boolean => !!(p.from || p.until);

/**
 * Is an offer (or the offer week of a note) valid on the day: from..until, both ends included (ADR 0012). The one rule for prices and for the
 * freshness of fetched offers (src/fetchPlan.ts). Regular prices never expire. A date that cannot be read makes the offer unusable.
 */
export function priceUsable(p: Pick<PriceRow, "from" | "until">, today: string): boolean {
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

/** A fetched offer as far as its validity goes; one without `price` is for the app only. */
type FetchedOffer = Pick<PriceRow, "from" | "until"> & { price?: number };

/** Has the offer a price for everybody? Without one its only row is for the app. */
export const hasOpenPrice = <T extends { price?: number }>(o: T): o is T & { price: number } => o.price !== undefined;

/** Does the plan use one of these fetched offers today? By `priceUsable`, and app offers only while app prices count. */
export const offersUsed = (offers: readonly FetchedOffer[], today: string, includeAppOnly = true): boolean =>
  offers.some((o) => priceUsable(o, today) && (includeAppOnly || hasOpenPrice(o)));

/** Have offers ended with none in use today? A preview that starts on a coming day does not count yet; only coming offers are none that ended. */
export function offersOver(offers: readonly FetchedOffer[], today: string, includeAppOnly = true): boolean {
  const ended = offers.some((o) => !!o.until && !priceUsable({ until: o.until }, today));
  return ended && !offersUsed(offers, today, includeAppOnly);
}

/**
 * Old = seen more than oldAfterDays ago. A regular price ages from Seen; an offer with a start but no end ages like a regular price
 * (from Seen, else from its start); an offer with an end never ages. No readable day: not old.
 */
export function priceOld(p: PriceRow, today: string, oldAfterDays: number): boolean {
  if (p.until) return false;
  const since = isoDay(p.seen) ?? (p.from ? isoDay(p.from) : null);
  const now = isoDay(today);
  return since !== null && now !== null && now - since > oldAfterDays;
}

const brandWords = (s: string): string =>
  normalize(s.normalize("NFKC"))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A name as words, folded: case, accents and punctuation do not count ("Ja!" and "ja" are the same; store names use it too). */
export const foldName = brandWords;

/** Same brand: equal word sequences after folding case, accents and punctuation ("Ja!" is "ja", but not "Ja! Natürlich"). */
export const sameBrand = (wanted: string, have: string): boolean => {
  const w = brandWords(wanted);
  return w !== "" && w === brandWords(have);
};

export interface PriceWish {
  key: string;
  /** The need comes from a container ("2 Dosen"): only pack prices fit it, never loose goods ("per kg"). */
  packOnly?: boolean;
  brand?: string;
  /** Needed amount; none: one pack (loose goods cannot be priced then). */
  amount?: number;
  unit?: string;
  /** The need is a packet of yeast (the dry bag), see `ShopItem.packet`: part of `needTag`. */
  packet?: string;
  /** Grams of the need (in g) that are pieces counted through typical piece weights: the price is an estimate. */
  estimatedPart?: number;
  /** The listed pieces inside `estimatedPart`: a price per piece gets the need back in pieces. */
  estimatedPieces?: number;
  /** Part of the amount that is converted from spoons, cups or between g and ml: an estimate (see ShopItem.convertedPart). */
  convertedPart?: number;
}

/** A usable price for what the item needs. */
export interface NeedPrice {
  row: PriceRow;
  /** EUR for the needed amount, rounded to cents. */
  price: number;
  offer: boolean;
  old: boolean;
  /** Whole packs the need takes, for a priced pack; undefined for loose goods, a row without amount or an item without amount. */
  packs?: number;
  /** The number of sheets could not be checked against the pack: at least this one pack (see PricedNeed.unchecked). */
  unchecked?: true;
  /** Grams the need in pieces was estimated at (src/pieceWeights.ts), because the store only has prices by weight. */
  estimated?: number;
  /** Unit of `estimated` when it is not grams. */
  estimatedUnit?: "ml";
  /** A merged need priced per piece: the pieces actually priced, all of them estimated (the weight was turned into pieces). */
  pieces?: number;
  /** Grams of one piece behind `pieces` (the estimate hint names it). */
  pieceGrams?: number;
  /** Grams of one bunch behind a weight priced in bunches (the estimate hint names it). */
  bunchGrams?: number;
  /** The bunches the weight makes (bunchGrams is their weight); `packs` are the packs bought for them. */
  bunches?: number;
  /** A mix of pack sizes or products that covers the need cheaper than one row ("1 x 500 g + 1 x 250 g"); `row` is the first part. */
  parts?: PricePart[];
}

/**
 * Tells the items of one key apart: the unit of the need, "!" for a need from a container and "~" for a packet of yeast (its amount is
 * grams like a cube's, see `ShopItem.packet`). Unique among the items of a key: the bundle keeps exactly these needs apart.
 */
export const needTag = (item: Pick<PriceWish, "unit" | "packOnly" | "packet">): string =>
  `${item.unit ?? ""}${item.packOnly ? "!" : ""}${item.packet ? "~" : ""}`;

/** The row is for this item: the same key, and when the row says which need it was matched for, that one. */
export const rowFits = (item: PriceWish, p: PriceRow): boolean =>
  p.item === item.key && (p.need === undefined || p.need === needTag(item));

function qualifies(item: PriceWish, p: PriceRow, s: ShopSettings, today: string): boolean {
  if (!rowFits(item, p) || (p.appOnly && !s.includeAppOnly) || !priceUsable(p, today)) return false;
  if (s.brand === "same" && item.brand && brandWords(item.brand) !== "") return sameBrand(item.brand, p.brand ?? "");
  return true;
}

/** What a mixed buy of several pack rows is made of: one part per row, the price of its packs. */
export interface PricePart {
  row: PriceRow;
  packs: number;
  /** EUR for these packs, rounded to cents. */
  price: number;
  /** Seen more than the age in the settings ago. */
  old: boolean;
}

/** The frame an estimate was made in (grams, millilitres, pieces): only rows priced in the same frame can be combined. */
const frameOf = (p: Pick<PricedNeed, "estimated" | "estimatedUnit" | "pieces">): string =>
  `${p.estimated ?? ""}|${p.estimatedUnit ?? ""}|${p.pieces ?? ""}`;

/** A pack row priced for the need: what a combination of packs of one store is made of. */
interface Candidate {
  row: PriceRow;
  priced: PricedNeed;
  price: number;
  capacity: number;
}

/**
 * The cheapest combination of the candidate packs of a store when it beats the single best row or ties with it at fewer packs or a
 * smaller surplus: "1 x 500 g + 1 x 250 g", or one other row ("1 x 750 g" over "3 x 250 g" at the same price); same rule as
 * cheapestCover (src/shopMixedPacks.ts). Null when the single best row stays or fewer than two rows can be combined.
 */
function mixedPrice(cur: NeedPrice, cands: Candidate[], today: string, s: ShopSettings): NeedPrice | null {
  const same = cands.filter((c) => frameOf(c.priced) === frameOf(cur));
  const cover = same.length > 1 ? cheapestCover(same) : null;
  if (!cover || cover.price > cur.price + EPS) return null;
  const parts = cover.parts.map(({ option, packs }) => ({
    row: option.row,
    packs,
    price: cents(packs * option.row.price),
    old: priceOld(option.row, today, s.oldAfterDays),
  }));
  if (parts.length === 1) {
    const [one] = parts;
    if (one.row === cur.row) return null;
    return { ...cur, row: one.row, price: cover.price, offer: isOffer(one.row), old: one.old, packs: one.packs };
  }
  if (cover.price >= cur.price - EPS && cur.packs !== undefined && parts.reduce((t, p) => t + p.packs, 0) >= cur.packs)
    return null;
  return {
    ...cur,
    row: parts[0].row,
    price: cover.price,
    offer: parts.some((p) => isOffer(p.row)),
    old: parts.some((p) => p.old),
    packs: undefined,
    parts,
  };
}

/** The stores whose real prices can beat a substitute: the chosen ones in the mode "chosen", else every store of the plan. */
export const realScope = (stores: readonly { id: string }[], req: { mode?: string; chosen?: string[] }): Set<string> =>
  new Set(req.mode === "chosen" ? (req.chosen ?? []) : stores.map((st) => st.id));

/**
 * The cheapest usable price for the item's need per store id (first one wins on a tie); computed once per item. A store with no exact
 * price gets one through the piece weights (a need in pieces, prices by weight) or the density (grams against millilitres); a price that
 * is already an estimate (a merged need of weight and pieces against a weight price) is compared with the per-piece price of the same
 * store, the cheaper one wins. A fallback row (a general item's price) only counts for a store that has no usable row of its own,
 * never through piece weights. Where packs of several sizes cover the need cheaper together than the best single row, the price is
 * that combination (`parts`).
 */
export function usablePrices(
  item: PriceWish,
  rows: PriceRow[],
  s: ShopSettings,
  today: string,
  scope?: ReadonlySet<string>,
): Map<string, NeedPrice> {
  // A substitute never beats a real price (src/productSubstitute.ts). Where any real row is usable (same rules as below; a fallback, a
  // `statt` or an ai-no row is none): a store with a real price of its own takes that one, a store with only a substitute keeps it only
  // when it is in `scope` (the chosen stores in the mode "chosen", else every store) and no store in `scope` has a real price.
  if (!rows.some((r) => r.substitute && rowFits(item, r))) return usableOf(item, rows, s, today);
  const all = usableOf(item, rows, s, today);
  const real = rows.filter((r) => !r.substitute);
  const strict = usableOf(
    item,
    real.filter((r) => !r.fallback && !r.earlier && !r.aiNo),
    s,
    today,
  );
  if (!strict.size) return all;
  const realAll = usableOf(item, real, s, today);
  const covered = !scope || [...strict.keys()].some((id) => scope.has(id));
  const out = new Map<string, NeedPrice>();
  for (const [store, p] of all) {
    const own = isSubstitutePrice(p) && strict.has(store) ? realAll.get(store) : undefined;
    if (!isSubstitutePrice(p)) out.set(store, p);
    else if (own) out.set(store, own);
    else if (scope?.has(store) && !covered) out.set(store, p);
  }
  return out;
}

/** A price made of a substitute product (wholly or in part): an estimate, never a store's best price elsewhere. */
export const isSubstitutePrice = (p: NeedPrice): boolean =>
  p.row.substitute === true || !!p.parts?.some((x) => x.row.substitute);

function usableOf(item: PriceWish, rows: PriceRow[], s: ShopSettings, today: string): Map<string, NeedPrice> {
  const best = new Map<string, NeedPrice>();
  // The size a title names ("Rispentomaten 500 g" sold "je Stück") is read here (kept per row and need by withTitledPack), so price, packs and plan line agree.
  const sized = rows.map((r) => withTitledPack(r, item));
  const take = (fallback: boolean, estimate: boolean, unchecked = false) => {
    // An unchecked price (one pack of unknown size) only serves a store without any other price, exact or estimated.
    const own = new Set(
      [...best].filter(([, v]) => fallback || unchecked || v.estimated === undefined).map(([k]) => k),
    );
    const cands = new Map<string, Candidate[]>();
    const touched = new Set<string>();
    for (const row of sized) {
      if (
        !!row.fallback !== fallback ||
        ((fallback || estimate || unchecked) && own.has(row.store)) ||
        !qualifies(item, row, s, today)
      )
        continue;
      const priced = priceNeed(row, item, estimate, unchecked);
      if (priced === null) continue;
      if (priced.capacity !== undefined)
        cands.set(row.store, [
          ...(cands.get(row.store) ?? []),
          { row, priced, price: row.price, capacity: priced.capacity },
        ]);
      const cur = best.get(row.store);
      if (!cur || priced.price < cur.price - EPS) {
        touched.add(row.store);
        best.set(row.store, {
          row,
          price: priced.price,
          offer: isOffer(row),
          old: priceOld(row, today, s.oldAfterDays),
          packs: priced.packs ?? packsForNeed(row, item, priced.need),
          ...(priced.estimated !== undefined ? { estimated: priced.estimated } : {}),
          ...(priced.estimatedUnit ? { estimatedUnit: priced.estimatedUnit } : {}),
          ...(priced.pieces !== undefined ? { pieces: priced.pieces } : {}),
          ...(priced.pieceGrams !== undefined ? { pieceGrams: priced.pieceGrams } : {}),
          ...(priced.bunchGrams !== undefined ? { bunchGrams: priced.bunchGrams, bunches: priced.bunches } : {}),
          ...(priced.unchecked ? { unchecked: true as const } : {}),
        });
      }
    }
    for (const store of touched) {
      const mixed = mixedPrice(best.get(store) as NeedPrice, cands.get(store) ?? [], today, s);
      if (mixed) best.set(store, mixed);
    }
  };
  take(false, false);
  take(false, true);
  take(false, true, true);
  take(true, false);
  return best;
}
