// Lidl, from paired tiles to offers (issue #238, ADR 0012 "fetched prices"): which rows of the flyer are kept and what they look like as
// `FetchedProduct`. A row is kept only when (1) its price passes the unit-price cross-check (price divided by the pack equals the printed unit price,
// 2 % plus a cent: the law requires it for packaged food, and it catches a price paired with the wrong name) or (2) it has no unit price but a
// strict layout: a "Je ..." pack line and an origin or class line ("Ursprung: Spanien", "Klasse I": fresh produce sold by the piece or bunch), or a
// pack of exactly 1 kg or 1 l (no unit price is printed then) with the price on the baseline of the tile's last line. A tile with a printed
// "Normalpreis" gives `price` (the normal price, small print) and `appPrice` (the big Lidl Plus price), each checked against its own unit price. Everything else is dropped and counted. Earlier prices, UVP and "-15 %" badges
// never pair (lidlLayout.ts); "Mit Lidl Plus" prices become `appPrice`. The page's validity ("Ab Mo. 30.11. bis Sa. 5.12.") gives the days of a row,
// else the flyer's week. Pure. Tests: tests/chains/lidlRows.test.ts.

import { addDays } from "../dates";
import { cleanText, isoDay, MAX_SIZE_TEXT, MAX_TITLE, plausiblePrice, unitPriceText } from "./common";
import { pairPage, type DropReason, type PairedRow, type UnitPrice, type Validity } from "./lidlLayout";
import type { FetchedProduct, TextItem } from "./types";

export interface Week {
  from: string;
  until: string;
}

export type Dropped = Record<DropReason | "inconsistent" | "unchecked", number>;

export interface FlyerRows {
  products: FetchedProduct[];
  /** Rows kept, and all rows that were not (by reason). */
  kept: number;
  dropped: Dropped;
}

const PACK = /^Je\s+(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml)\b/i;

/** The pack in kilograms or litres, from the printed pack line ("Je 500 g", "Je 4 x 125 g"); undefined for pieces, bunches and the like. */
export function packQuantity(pack: string | undefined): { per: "kg" | "l"; amount: number } | undefined {
  const m = pack ? PACK.exec(pack) : null;
  if (!m) return undefined;
  const n = Number(m[2].replace(",", ".")) * (m[1] ? Number(m[1]) : 1);
  const unit = m[3].toLowerCase();
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return unit === "g" || unit === "ml"
    ? { per: unit === "g" ? "kg" : "l", amount: n / 1000 }
    : { per: unit as "kg" | "l", amount: n };
}

/** Does the price fit the printed unit price for the pack? */
const fits = (price: number, amount: number, unit: number): boolean =>
  Math.abs(price / amount - unit) <= 0.02 * unit + 0.01;

type Verdict = { keep: true; price?: number; appPrice?: number } | { keep: false; why: "inconsistent" | "unchecked" };

/** The price if it fits its unit price for the pack, else undefined. */
function verified(
  price: number | undefined,
  unit: UnitPrice | undefined,
  q: { per: "kg" | "l"; amount: number } | undefined,
) {
  return price !== undefined && unit && q && q.per === unit.per && fits(price, q.amount, unit.value)
    ? price
    : undefined;
}

/** Keeps the prices of a row that pass the check, or applies the strict layout rule to a row that cannot be checked. */
function judge(row: PairedRow): Verdict {
  const q = packQuantity(row.pack);
  const price = verified(row.price, row.unit, q);
  const appPrice = verified(row.appPrice, row.appUnit, q);
  if (price !== undefined || appPrice !== undefined)
    return { keep: true, ...(price !== undefined ? { price } : {}), ...(appPrice !== undefined ? { appPrice } : {}) };
  const checkable = (row.unit ?? row.appUnit) && q && q.per === (row.unit ?? row.appUnit)?.per;
  // No unit price printed: a tile of fresh produce (origin or class line) with a pack line, price beside the text or under it; or a pack of exactly
  // 1 kg or 1 l (the law needs no unit price then, the price is the unit price) with the price beside the text.
  const one = q !== undefined && q.amount === 1;
  const strict =
    !!row.pack &&
    !row.unit &&
    !row.appUnit &&
    ((row.layout === "side" && (row.origin || one)) || (row.layout === "below" && row.origin));
  if (checkable) return { keep: false, why: "inconsistent" };
  return strict
    ? {
        keep: true,
        ...(row.price !== undefined ? { price: row.price } : {}),
        ...(row.appPrice !== undefined ? { appPrice: row.appPrice } : {}),
      }
    : { keep: false, why: "unchecked" };
}

/** The days of a page validity inside the flyer's week (a month and day without a year; the year follows the week); undefined when it does not fit. */
export function validityDays(v: Validity | undefined, week: Week): Week | undefined {
  if (!v) return undefined;
  const year = Number(week.until.slice(0, 4));
  const two = (n: number): string => String(n).padStart(2, "0");
  const fromYear = v.fromMonth > v.untilMonth ? year - 1 : year;
  const from = isoDay(`${fromYear}-${two(v.fromMonth)}-${two(v.fromDay)}`);
  const until = isoDay(`${year}-${two(v.untilMonth)}-${two(v.untilDay)}`);
  if (!from || !until || from > until) return undefined;
  const inside = from >= addDays(week.from, -21) && until <= addDays(week.until, 21);
  return inside ? { from, until } : undefined;
}

/** A short stable id from the row's own text (not its page, which moves from week to week). */
function hashId(text: string): string {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0;
  return h.toString(36);
}

function productOf(row: PairedRow, v: Extract<Verdict, { keep: true }>, week: Week): FetchedProduct | undefined {
  const price = plausiblePrice(v.price);
  const appPrice = plausiblePrice(v.appPrice);
  const title = cleanText(row.name, MAX_TITLE);
  if (!title || (price === undefined && appPrice === undefined)) return undefined;
  const days = validityDays(row.validity, week) ?? week;
  // "Je 100 g" is a pack of 100 g on the flyer, but the writer reads "je 100 g" as goods sold by weight: the "Je" goes when the pack is a
  // quantity other than exactly 1 kg or 1 l ("Je 1 kg" is read as "per kg", which is right for the produce sold by the kilo).
  const q = packQuantity(row.pack);
  const sizeText = cleanText(q && q.amount !== 1 ? row.pack?.replace(/^Je\s+/i, "") : row.pack, MAX_SIZE_TEXT);
  // The writer checks the pack against `price ?? appPrice`; the unit price given is the one printed for that price.
  const unit = price !== undefined ? row.unit : row.appUnit;
  return {
    id: `l-${hashId(`${title}|${price ?? ""}|${appPrice ?? ""}|${sizeText}`)}`,
    title,
    ...(price !== undefined ? { price } : {}),
    ...(appPrice !== undefined ? { appPrice } : {}),
    ...(sizeText ? { sizeText } : {}),
    ...(unit ? { unitPriceText: unitPriceText(unit.value, unit.per) } : {}),
    from: days.from,
    until: days.until,
    kind: "offer",
  };
}

/** The offers of a whole flyer: all pages' text items in, the rows that pass the checks out, with the count of those that did not. */
export function parseFlyer(pages: TextItem[][], week: Week): FlyerRows {
  const dropped: Dropped = { noText: 0, ambiguous: 0, unclear: 0, inconsistent: 0, unchecked: 0 };
  const products: FetchedProduct[] = [];
  const used = new Map<string, number>();
  for (const items of pages) {
    const page = pairPage(items);
    for (const k of Object.keys(page.dropped) as DropReason[]) dropped[k] += page.dropped[k];
    for (const row of page.rows) {
      const verdict = judge(row);
      const product = verdict.keep ? productOf(row, verdict, week) : undefined;
      if (!verdict.keep) dropped[verdict.why]++;
      else if (!product) dropped.unclear++;
      else {
        const n = (used.get(product.id) ?? 0) + 1;
        used.set(product.id, n);
        products.push(n > 1 ? { ...product, id: `${product.id}-${n}` } : product);
      }
    }
  }
  return { products, kept: products.length, dropped };
}

/** One plain line for the note: how many rows were kept and dropped. */
export function summaryNote(r: FlyerRows): string {
  const total = Object.values(r.dropped).reduce((a, b) => a + b, 0);
  const parts = (Object.entries(r.dropped) as [keyof Dropped, number][])
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${k}`);
  return `Lidl: ${r.kept} offers kept, ${total} rows of the flyer dropped${parts.length ? ` (${parts.join(", ")})` : ""}.`;
}
