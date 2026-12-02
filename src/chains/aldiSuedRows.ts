// The products of an Aldi Süd flyer page as offer rows (issue #238, ADR 0012 "Aldi Süd"): `hotspots_data.json` of a page range is a list of
// hotspots; a hotspot of type "product" holds `products[]` with `title`, `brand`, `price` (the price before the offer when `discountedPrice`
// exists), `discountedPrice`, `productType` (the retailer's category), `customLabel1` (first day), `customLabel2` (pack, "je 500-g-Packung")
// and `customLabel9` (unit price, "kg-Preis 1.29"). Prices come as strings. Only facts are kept: descriptions, photos, image addresses, the
// shop links and the recipe hotspots (no price) are dropped. Many food products have no `productType`: they are food when the pack or the unit
// price is a weight or a volume. Pure, no Obsidian, no network. Tests: tests/chains/aldiSued.test.ts, tests/chains/aldiSuedHostile.test.ts.

import { parseJson } from "../socialText";
import {
  asRecord,
  cleanText,
  isNonFoodBlock,
  MAX_BRAND,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
} from "./common";
import { startDay } from "./aldiSuedData";
import type { FetchedProduct } from "./types";

/** More hotspots than this in one file are not read (the real files have up to about 30). */
const MAX_HOTSPOTS = 400;
const MAX_ID = 40;

/**
 * First part of the retailer's category that is not food ("Spielwaren - Plüsch", "Wasch-/Putz-/Reinigungsmittel - Putzmittel") and that the
 * shared list of non-food blocks (`isNonFoodBlock`: haushalt, deko, heimwerk, sport, tierbedarf ...) does not know; only Aldi's own terms.
 */
const NON_FOOD_TYPE =
  /^(?:spielwaren|.*textilien|schuhe|lederwaren|schirme|k(?:ö|oe)rper|wasch|putz|folien|papier|schreibwaren|tiernahrung|bekleidung|batterie|leuchtmittel|kerzen|b(?:ü|ue)cher|baby(?:pflege|artikel)|medizin|gesundheit|arznei|hygiene|reinigung|freizeit|camping|bastel|geschenk)/i;
/** Names of products without a category that are health or household goods although they come in ml or g. */
const NON_FOOD_NAME =
  /multinorm|(?:augen|nasen|ohren|husten)tropfen|tabletten|brausetab|(?:husten|nasen)(?:sirup|saft)|nasenspray|ampulle|pr(?:ä|ae)parat|vitamin-?(?:kapsel|tablet|brause)|magnesium-?(?:kapsel|tablet|brause|citrat)|calcium-?(?:kapsel|tablet|brause)|elektrolyt-?(?:pulver|tablet|brause)|immun-?(?:kapsel|tablet|brause)|waschmittel|(?:wasch|geschirr|sp(?:ü|ue)l)\w*pods|reiniger|weichsp|folie|zahn|shampoo|duschgel|seife/i;

/** A price from the page: a number, or a string such as "4.89" or "4,89"; undefined for anything else or not plausible. */
function priceOf(v: unknown): number | undefined {
  if (typeof v === "number") return plausiblePrice(v);
  if (typeof v !== "string") return undefined;
  const m = /^\s*(\d{1,4}(?:[.,]\d{1,3})?)\s*$/.exec(v);
  return m ? plausiblePrice(Number(m[1].replace(",", "."))) : undefined;
}

/** The retailer's id of a product: the webshop identifier ("266553_kw49", which names the week) or the numeric id. */
const idOf = (v: unknown): string =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? String(v) : cleanText(v, MAX_ID);

/** Does the text give a weight or a volume ("je 500-g-Packung", "kg-Preis 1.29", "l-Preis 0.86")? */
const WEIGHT_OR_VOLUME = /(?:^|[\s,(-])\d[\d.,]*\s*-?\s*(?:kg|g|l|ml)(?![\p{L}])|(?:^|\s)(?:kg|l)-preis/iu;

function isFood(p: Record<string, unknown>, title: string, brand: string, size: string, unit: string): boolean {
  const type = cleanText(p.productType, 100);
  if (type) {
    const first = type.split(" - ")[0];
    return !NON_FOOD_TYPE.test(first) && !isNonFoodBlock(first);
  }
  if (NON_FOOD_NAME.test(`${title} ${brand}`)) return false;
  return WEIGHT_OR_VOLUME.test(size) || WEIGHT_OR_VOLUME.test(unit);
}

export interface ParsedHotspots {
  products: FetchedProduct[];
  /** Products seen (with a price field, before dropping non-food and implausible ones). */
  seen: number;
  /** Food products whose price (or offer price) is not plausible. */
  implausible: number;
  /** Food products whose start day lies more than a week away from the flyer's week (not plausible, left out). */
  outside: number;
  /** The file is a list, so it has the shape (also when it has no product). */
  shaped: boolean;
}

function rowOf(
  p: Record<string, unknown>,
  week: { from: string; until: string },
  preview: boolean,
): FetchedProduct | "implausible" | "outside" | null {
  const title = cleanText(p.title, MAX_TITLE);
  const brand = cleanText(p.brand, MAX_BRAND);
  const size = cleanText(p.customLabel2, MAX_SIZE_TEXT);
  const unit = cleanText(p.customLabel9, MAX_SIZE_TEXT);
  if (!title || p.price === undefined) return null;
  if (!isFood(p, title, brand, size, unit)) return null;
  const id = idOf(p.webshopIdentifier) || idOf(p.id);
  const before = priceOf(p.price);
  const hasOffer = p.discountedPrice !== undefined && p.discountedPrice !== null && p.discountedPrice !== "";
  const offer = hasOffer ? priceOf(p.discountedPrice) : before;
  if (!id || offer === undefined || (hasOffer && before === undefined)) return "implausible";
  const from = startDay(p.customLabel1, week);
  if (!from) return "outside";
  const pfand = /pfand\s*(\d{1,3}(?:[.,]\d{1,2})?)/i.exec(unit);
  const deposit = pfand ? plausibleDeposit(Number(pfand[1].replace(",", "."))) : undefined;
  const unitText = unit.replace(/;?\s*zzgl\.?\s*pfand.*$/i, "").trim();
  const category = cleanText(p.productType, 60);
  return {
    id,
    title,
    ...(brand ? { brand } : {}),
    price: offer,
    ...(size ? { sizeText: size } : {}),
    ...(unitText && WEIGHT_OR_VOLUME.test(unitText) ? { unitPriceText: unitText } : {}),
    ...(deposit ? { deposit } : {}),
    from,
    until: week.until,
    ...(hasOffer && before !== undefined && before > offer ? { earlier: before } : {}),
    ...(category ? { category } : {}),
    kind: "offer",
    ...(preview ? { preview: true } : {}),
  };
}

/**
 * The offer rows of one `hotspots_data.json`. `week` is the flyer's week (Monday to Saturday); an offer starts on its `customLabel1` day
 * and ends on the Saturday. A product with `discountedPrice` is an offer at that price with the `price` as the earlier one; one without is
 * an offer at `price`. Ids are the retailer's `webshopIdentifier` ("266553_kw49", which names the week) and are unique within `taken`.
 */
export function parseHotspots(
  text: string,
  week: { from: string; until: string },
  preview: boolean,
  taken: Set<string>,
): ParsedHotspots {
  const list = parseJson(text);
  if (!Array.isArray(list)) return { products: [], seen: 0, implausible: 0, outside: 0, shaped: false };
  const out: ParsedHotspots = { products: [], seen: 0, implausible: 0, outside: 0, shaped: true };
  for (const hotspot of list.slice(0, MAX_HOTSPOTS)) {
    const h = asRecord(hotspot);
    if (h?.type !== "product" || !Array.isArray(h.products)) continue;
    for (const item of h.products.slice(0, 20)) {
      const p = asRecord(item);
      if (!p || p.price === undefined) continue;
      out.seen++;
      const row = rowOf(p, week, preview);
      if (row === "implausible") out.implausible++;
      else if (row === "outside") out.outside++;
      else if (row && !taken.has(row.id)) {
        taken.add(row.id);
        out.products.push(row);
      }
    }
  }
  return out;
}
