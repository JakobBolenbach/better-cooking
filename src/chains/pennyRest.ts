// Penny, the offers JSON the page itself calls (issue #238, ADR 0012): GET /.rest/offers/by-category/<week>/<category>?region=<region>
// returns `offerTiles`. It is read for the categories that hold app-only offers, because the page's JSON-LD gives only the app price
// there, and for the other food categories (up to a cap), because only the tiles show the struck-through earlier price. A tile has
// `price` (without the app) and `benefitPrice` (with the app, "1.49²"), the unit price of the price without the app (`basePrice`), and
// `originalPrice` with `originalPriceType` ("striketrough" for the page's own earlier price, "uvp" for the manufacturer's suggestion).
// Only a struck-through earlier price is kept, never a UVP, never `listPrice` or `crossOutPrice` (the page does not say what they are).
// The tile's `type` is not read: on the real page it says "food" for drugstore goods and plants. Tiles that are no offers (teasers)
// have no price. Facts only. Pure. Tests: tests/chains/penny.test.ts.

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
    });
  }
  return out;
}

/** The most tile requests one run makes (the real page has about 25 food categories, 12 of them with app offers): the app categories come first. */
export const MAX_TILE_REQUESTS = 15;

/**
 * The categories whose tiles are asked for, in page order, no repeats: first those with an app-only offer (without the tile their price
 * without the app is unknown), then the other categories (their tiles hold struck-through earlier prices, Penny's only source of regular
 * prices), up to `MAX_TILE_REQUESTS`. `cut` is set when categories with app offers did not fit.
 */
export function tileCategories(offers: PennyOffer[], max = MAX_TILE_REQUESTS): { categories: string[]; cut: boolean } {
  const unique = (list: PennyOffer[]): string[] => [...new Set(list.map((o) => o.category).filter(Boolean))];
  const app = unique(offers.filter((o) => o.appOnly));
  const rest = unique(offers).filter((c) => !app.includes(c));
  return { categories: [...app, ...rest].slice(0, Math.max(0, max)), cut: app.length > max };
}

/**
 * The offers with the facts of their tiles. A tile with an app price gives `appPrice`, and for an app-only offer also `price` (without
 * the app) with its unit price. An app-only offer without such a tile keeps the app price from the page and has no `price` (the page shows none,
 * never 0). The earlier price counts only when it is above the price it is compared with.
 */
export function applyTiles(offers: PennyOffer[], tiles: Map<string, PennyTile>): PennyOffer[] {
  const out: PennyOffer[] = [];
  for (const o of offers) {
    const tile = tiles.get(o.key);
    if (!tile) {
      out.push(o);
      continue;
    }
    const row = { ...o.row };
    if (tile.appPrice !== undefined) {
      row.appPrice = tile.appPrice;
      if (o.appOnly && tile.price !== undefined) {
        row.price = tile.price;
        if (tile.unit) row.unitPriceText = tile.unit;
      }
    }
    const shown = row.price ?? row.appPrice;
    if (tile.earlier !== undefined && shown !== undefined && tile.earlier > shown) row.earlier = tile.earlier;
    out.push({ ...o, row });
  }
  return out;
}
