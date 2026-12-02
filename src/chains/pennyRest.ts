// Penny, the offers JSON the page itself calls (issue #238, ADR 0012): GET /.rest/offers/by-category/<week>/<category>?region=<region>
// returns `offerTiles`. It is read only for the categories that hold app-only offers, because the page's JSON-LD gives only the app price
// there: a tile has `price` (without the app) and `benefitPrice` (with the app, "1.49²"), the unit price of the price without the app
// (`basePrice`), the type "food" or "non-food", and `originalPrice` with `originalPriceType` ("striketrough" for the page's own earlier
// price, "uvp" for the manufacturer's suggestion). Only a struck-through earlier price is kept, never a UVP, never `listPrice` or
// `crossOutPrice` (the page does not say what they are). Tiles that are no offers (teasers) have no price. Facts only. Pure.
// Tests: tests/chains/penny.test.ts.

import { asRecord } from "./common";
import { CATEGORY, slugOf, type PennyOffer } from "./pennyOffers";
import { baseUnit, priceText } from "./pennyText";

const MAX_TILES = 600;

export interface PennyTile {
  /** The price without the app, if the tile shows one. */
  price?: number;
  /** The price with the app (`benefitPrice`), if the tile shows one. */
  appPrice?: number;
  /** The unit price of `price`, in the retailer's form. */
  unit?: string;
  /** The page's own struck-through earlier price. */
  earlier?: number;
  nonFood: boolean;
}

/** The tiles of the answer of one category by `<category>/<slug>`, or null when the answer has no `offerTiles` (the page changed). */
export function parseTiles(text: string, category: string): Map<string, PennyTile> | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const list = asRecord(data)?.offerTiles;
  if (!Array.isArray(list) || !CATEGORY.test(category)) return null;
  const out = new Map<string, PennyTile>();
  for (const entry of list.slice(0, MAX_TILES)) {
    const t = asRecord(entry);
    const slug = slugOf(t?.linkHref);
    if (!t || !slug || t.price === undefined) continue;
    const price = priceText(t.price);
    const appPrice = priceText(t.benefitPrice);
    const striked = typeof t.originalPriceType === "string" && /^strike/i.test(t.originalPriceType);
    const earlier = striked ? priceText(t.originalPrice) : undefined;
    const unit = baseUnit(t.basePrice);
    out.set(`${category}/${slug}`, {
      ...(price !== undefined ? { price } : {}),
      ...(appPrice !== undefined ? { appPrice } : {}),
      ...(unit ? { unit } : {}),
      ...(earlier !== undefined ? { earlier } : {}),
      nonFood: typeof t.type === "string" && /non-?food/i.test(t.type),
    });
  }
  return out;
}

/** The categories (in page order, no repeats) that hold an app-only food offer: only these are asked for tiles. */
export function appCategories(offers: PennyOffer[]): string[] {
  const out: string[] = [];
  for (const o of offers) if (o.appOnly && o.category && !out.includes(o.category)) out.push(o.category);
  return out;
}

/**
 * The offers with the facts of their tiles. A tile with an app price gives `price` (without the app) and `appPrice`; an app-only offer
 * without such a tile keeps the app price from the page and has no price without the app (`price` 0: the page shows none). A tile of a
 * non-food product drops the offer. The earlier price counts only when it is above the price it is compared with.
 */
export function applyTiles(offers: PennyOffer[], tiles: Map<string, PennyTile>): PennyOffer[] {
  const out: PennyOffer[] = [];
  for (const o of offers) {
    const tile = tiles.get(o.key);
    if (!tile) {
      out.push(o);
      continue;
    }
    if (tile.nonFood) continue;
    const row = { ...o.row };
    if (tile.appPrice !== undefined) {
      row.appPrice = tile.appPrice;
      if (o.appOnly) {
        row.price = tile.price ?? 0;
        // The page's unit price was the app price's; the tile's belongs to the price without the app.
        if (tile.price !== undefined && tile.unit) row.unitPriceText = tile.unit;
        else delete row.unitPriceText;
      }
    }
    const shown = row.price > 0 ? row.price : (row.appPrice ?? 0);
    if (tile.earlier !== undefined && tile.earlier > shown) row.earlier = tile.earlier;
    out.push({ ...o, row });
  }
  return out;
}
