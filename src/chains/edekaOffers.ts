// EDEKA, the offers (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"): GET /maerkte/<id>/angebote/ is one server-rendered page (Phoenix LiveView,
// about 120 KB compressed, 2 MB read) with every offer of the market's week. Per offer it holds a card and a `<dialog id="dialog-angebot-<uuid>">` with the
// full text: the title (`<h3><span>Angebot:</span> Title</h3>`), price labels as plain text ("Festpreis von 0.69€", "Rabattierter Preis von 0.99€ (Insgesamt
// -34% Rabatt)", "App Preis von 0.59€"), the pack line, "Grundpreis: 1kg = € 7,92" (with an app price "Grundpreis mit App" and "Grundpreis ohne App") and a
// tracking attribute with JSON (the category). One line says "Gültig vom <strong>30.11.2026</strong> bis zum <strong>05.12.2026</strong>" for all offers, and
// "Marktadresse" links the market's own page. Reading rules:
// - The price is the visible label: "Festpreis" and "Rabattierter Preis" are what a customer pays; "App Preis" is `appPrice` (needs the EDEKA app, flagged like Penny's).
//   An offer with only an app label is an app-only row. The JSON price is not used (18 of 233 offers lack it in the real page, and it does not tell the app price).
// - No `earlier` price: the page shows "Niedrigster Gesamtpreis der letzten 30 Tage" and a percentage, which is no "statt" price of the retailer.
// - Only the page's own validity line gives days; a page without it, with another market's address or without a single readable offer is not understood
//   (`parseOffersPage` gives null, the run ends `changed`, nothing is written). Non-food categories ("Non-Food", "Drogerie", "Tiernahrung") are dropped.
// - Facts only: no images, no image addresses, no PAYBACK or coupon texts. Pure; the fetch is the injected `get`. Tests: tests/chains/edekaOffers.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { asRecord, isNonFoodBlock, isoDay, MAX_SIZE_TEXT, MAX_TITLE, plausiblePrice, text } from "./common";
import { baseUnitPrice, euroAmount, germanDay, offersPath, ORIGIN, packText, parseMarketId } from "./edekaData";
import { flyerState } from "./globusOffers";
import { addDays, changed } from "./offerWeek";
import type { ChainOutcome, FetchedProduct, Get, Market } from "./types";

const DIALOG = '<dialog id="dialog-angebot-';
const MAX_DIALOGS = 1500;
const MAX_DIALOG_BYTES = 30_000;
const UUID = /^[0-9a-f][0-9a-f-]{7,39}$/i;

export interface ParsedOffers {
  products: FetchedProduct[];
  /** The page's validity line; the rows carry the same days. */
  week: { from: string; until: string };
  /** The market whose page this is, from "Marktadresse" (undefined when the page has no such link). */
  market?: string;
  /** Distinct offers found (before dropping non-food and offers without a plausible price). */
  seen: number;
  /** Food offers without a plausible price. */
  implausible: number;
}

const NON_FOOD_CATEGORY = /^non-?food$|tiernahrung/i;
const isNonFood = (category: string): boolean => NON_FOOD_CATEGORY.test(category) || isNonFoodBlock(category);

/** The JSON of the tracking attribute of a dialog (an HTML attribute), or undefined. */
function tracking(box: string): Record<string, unknown> | undefined {
  const raw = /data-tracking-event="([^"]{1,3000})"/.exec(box)?.[1];
  if (!raw) return undefined;
  try {
    const data: unknown = JSON.parse(text(raw, 3000));
    return asRecord(Array.isArray(data) ? data[1] : undefined);
  } catch {
    return undefined;
  }
}

/** The prices of the labels of a dialog: what is paid, and what the app price is. */
function prices(box: string): { price?: number; appPrice?: number } {
  const label = (name: string): number | undefined => {
    const m = new RegExp(`${name}\\s+von\\s+(\\d{1,4}[.,]\\d{2})\\s*€`).exec(box);
    return plausiblePrice(euroAmount(m?.[1]));
  };
  const price = label("Festpreis") ?? label("Rabattierter Preis");
  const appPrice = label("App Preis");
  return { ...(price !== undefined ? { price } : {}), ...(appPrice !== undefined ? { appPrice } : {}) };
}

/** The unit price of a dialog: "ohne App" belongs to the price without the app, "mit App" only to an app-only offer. */
function unitPrice(box: string, appOnly: boolean): string | undefined {
  const flat = text(box.replace(/<br\s*\/?>/gi, " | "), 8000);
  const grab = (re: RegExp): string | undefined => re.exec(flat)?.[1];
  const plain = grab(/Grundpreis:\s*([^|]{1,80})/);
  const without = grab(/Grundpreis ohne App:\s*([^|]{1,80})/);
  const withApp = grab(/Grundpreis mit App:\s*([^|]{1,80})/);
  const line = appOnly ? (withApp ?? plain) : (without ?? plain);
  return line ? baseUnitPrice(line) : undefined;
}

/** One offer of a dialog: the row, "skip" for non-food, "implausible" for a food offer without a usable price, null for something that is no offer. */
function offerRow(
  id: string,
  box: string,
  week: { from: string; until: string },
): FetchedProduct | "skip" | "implausible" | null {
  const track = tracking(box);
  const heading = /<h3\b[^>]*>\s*<span\b[^>]*>\s*Angebot:\s*<\/span>([\s\S]{1,400}?)<\/h3>/.exec(box)?.[1];
  const title = text(heading, MAX_TITLE) || text(track?.promotion_item_name, MAX_TITLE);
  if (!UUID.test(id) || !title) return null;
  const category = text(track?.promotion_item_category, 60);
  if (category && isNonFood(category)) return "skip";
  const { price, appPrice } = prices(box);
  if (price === undefined && appPrice === undefined) return "implausible";
  const pack = /<\/h3>[\s\S]{0,1500}?<p\b[^>]*>\s*<span\b[^>]*>([\s\S]{1,600}?)<\/span>\s*<\/p>/.exec(box)?.[1];
  const sizeText = packText(pack, MAX_SIZE_TEXT);
  const unit = unitPrice(box, price === undefined);
  return {
    id,
    title,
    ...(price !== undefined ? { price } : {}),
    ...(appPrice !== undefined ? { appPrice } : {}),
    ...(sizeText ? { sizeText } : {}),
    ...(unit ? { unitPriceText: unit } : {}),
    from: week.from,
    until: week.until,
    ...(category ? { category } : {}),
    kind: "offer",
  };
}

/** The validity line "Gültig vom 30.11.2026 bis zum 05.12.2026" as two ISO days (at most 14 days apart); undefined when it is not there or not plausible. */
export function validity(html: string): { from: string; until: string } | undefined {
  const m =
    /Gültig vom\s*(?:<strong\b[^>]*>)?\s*(\d{1,2}\.\d{1,2}\.\d{4})\s*(?:<\/strong>)?\s*bis zum\s*(?:<strong\b[^>]*>)?\s*(\d{1,2}\.\d{1,2}\.\d{4})/.exec(
      html,
    );
  const from = isoDay(germanDay(m?.[1]));
  const until = isoDay(germanDay(m?.[2]));
  return from && until && from <= until && until <= addDays(from, 14) ? { from, until } : undefined;
}

/**
 * The offers of one market's page (the text), or null when it is not understood: no validity line, no offer dialog, or no readable offer at all.
 * An offer that appears twice keeps its first row.
 */
export function parseOffersPage(html: string): ParsedOffers | null {
  const week = validity(html);
  if (!week) return null;
  const products = new Map<string, FetchedProduct>();
  const all = new Set<string>();
  let implausible = 0;
  for (const part of html.split(DIALOG).slice(1, MAX_DIALOGS + 1)) {
    const end = part.indexOf("</dialog>");
    const box = part.slice(0, end < 0 || end > MAX_DIALOG_BYTES ? MAX_DIALOG_BYTES : end);
    const id = /^([0-9A-Za-z-]{1,40})"/.exec(box)?.[1] ?? "";
    if (all.has(id)) continue;
    const row = offerRow(id, box, week);
    if (row === null) continue;
    all.add(id);
    if (row === "implausible") implausible++;
    else if (row !== "skip") products.set(id, row);
  }
  if (!all.size) return null;
  const market = /Marktadresse:\s*<a\b[^>]*href="\/maerkte\/(\d{4,8})\/"/.exec(html)?.[1];
  return { products: [...products.values()], week, ...(market ? { market } : {}), seen: all.size, implausible };
}

const GONE: Omit<ChainOutcome, "urls"> = {
  status: "error",
  products: [],
  note: "EDEKA: the offer page of this market is gone; search for the market again.",
};

/** The offers of the market: one request. A market id of another shape is refused before any address is built. */
export async function fetchEdekaOffers(market: Market | null, get: Get, today: string): Promise<ChainOutcome> {
  const id = parseMarketId(market?.id);
  if (!id) return { status: "error", products: [], urls: [], note: "EDEKA: no valid market was chosen." };
  const url = `${ORIGIN}${offersPath(id)}`;
  const urls = [url];
  let html: string | null = null;
  try {
    const res = await get(url);
    if (res.status === 404 || res.status === 410) return { ...GONE, urls };
    html = res.status === 200 ? res.text : null;
  } catch (e) {
    return failedOutcome(e, urls);
  }
  const read = html === null ? null : parseOffersPage(html);
  if (!read) return changed(urls, "EDEKA: the offer page was not understood (the page changed); nothing was written.");
  if (read.market !== undefined && read.market !== id) return changed(urls, "EDEKA: the page is for another market.");
  const bad = implausibleShare(read.implausible, read.seen);
  if (bad) return changed(urls, `EDEKA: ${bad}`);
  if (!read.products.length) return changed(urls, "EDEKA: the page has no food offers.");
  const flyer = flyerState([read.week], today);
  if (flyer.state === "stale")
    return changed(urls, "EDEKA: the offers are not for this week or the next (an old page, or the dates changed).");
  const preview = flyer.state === "upcoming";
  const note =
    flyer.state === "gap"
      ? `EDEKA: this is last week's page (until ${read.week.until}); the new one is not published yet.`
      : preview
        ? `EDEKA: the page already is next week's (from ${read.week.from}).`
        : undefined;
  const products = preview ? read.products.map((r) => ({ ...r, preview: true })) : read.products;
  return { status: "ok", products, urls, week: flyer.week, ...(note ? { note } : {}) };
}
