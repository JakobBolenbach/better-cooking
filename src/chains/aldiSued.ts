// Aldi Süd, the offers (issue #238, ADR 0012 "Aldi Süd"): the digital flyer at https://prospekt.aldi-sued.de/ . The address redirects to the
// current week's flyer (`/kw49-26-op-mp/`); its page holds the `cacheToken` and the days of validity, `spreads.json` the page ranges, and
// `page/<range>/hotspots_data.json` the products (the retailer's llms.txt names these files as the source for structured offers; the main
// site www.aldi-sued.de refuses automated requests and is never asked). One flyer for all of Aldi Süd, so the chain has no market. About 20
// requests and 1.5 MB for this week, as many again for next week's preview. Prices of a store can differ; the page says so, and the offers carry
// the fetch date. Regular prices: none (the site shows none); the flyer's "price before the offer" is an `earlier` row. Facts only: no
// descriptions, images or addresses. Parsers: aldiSuedData.ts, aldiSuedRows.ts. Tests: tests/chains/aldiSued.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import type { ChainOutcome, ChainSource, FetchedProduct, Get } from "./types";
import { changed, offerWeek, previewRows } from "./offerWeek";
import {
  flyerUrl,
  hotspotsUrl,
  HOST,
  nextSlugs,
  parseFlyerPage,
  parseSpreadRanges,
  ROOT_URL,
  spreadsUrl,
  type FlyerPage,
} from "./aldiSuedData";
import { parseHotspots } from "./aldiSuedRows";

interface Read {
  products: FetchedProduct[];
  /** Page ranges whose file could not be read (a gap of the flyer). */
  gaps: number;
  seen: number;
  implausible: number;
}

const emptyRead = (): Read => ({ products: [], gaps: 0, seen: 0, implausible: 0 });

/**
 * Reads the flyer of `page` (its spreads and every hotspot file) into `out`, which keeps what was read when `get` throws. Null when
 * `spreads.json` has not the shape.
 */
async function readFlyer(
  page: FlyerPage,
  get: Get,
  urls: string[],
  preview: boolean,
  taken: Set<string>,
  out: Read = emptyRead(),
  probe = 0,
): Promise<Read | null> {
  const spreads = spreadsUrl(page);
  urls.push(spreads);
  const res = await get(spreads);
  const ranges = res.status === 200 ? parseSpreadRanges(res.text) : null;
  if (!ranges) return null;
  for (const [n, range] of ranges.entries()) {
    // Next week's flyer is often online before its prices are: when the first `probe` files have no priced product, the rest is not read.
    if (probe && n === probe && !out.seen) break;
    const url = hotspotsUrl(page, range);
    urls.push(url);
    const file = await get(url);
    const parsed = file.status === 200 ? parseHotspots(file.text, page.week, preview, taken) : null;
    if (!parsed?.shaped) {
      out.gaps++;
      continue;
    }
    out.products.push(...parsed.products);
    out.seen += parsed.seen;
    out.implausible += parsed.implausible;
  }
  return out;
}

/** Files of the preview flyer read before it counts as "not priced yet" (the cover and the first spreads of this week's flyer have 0, 7, 16 and 16 priced products). */
const PREVIEW_PROBE = 4;

/** Next week's flyer page: the first of the possible slugs that is published, or null (not published yet). */
async function previewPage(slug: string, get: Get, urls: string[], after: string): Promise<FlyerPage | null> {
  for (const next of nextSlugs(slug)) {
    const url = flyerUrl(next);
    urls.push(url);
    const res = await get(url);
    const page = res.status === 200 ? parseFlyerPage(res.text) : null;
    // A flyer whose days do not follow this week's is not next week's.
    if (page && page.week.from > after) return page;
  }
  return null;
}

/** The preview: next week's rows, or a note why there are none; a refusal (blocked) is thrown to the caller. */
async function readPreview(
  now: FlyerPage,
  get: Get,
  urls: string[],
  taken: Set<string>,
): Promise<{ rows: FetchedProduct[]; note?: string }> {
  const page = await previewPage(now.slug, get, urls, now.week.until);
  if (!page) return { rows: [] };
  const later = await readFlyer(page, get, urls, true, new Set(taken), emptyRead(), PREVIEW_PROBE);
  if (!later || implausibleShare(later.implausible, later.implausible + later.products.length))
    return { rows: [], note: "Aldi Süd: the preview flyer could not be read." };
  const rows = previewRows(later.products, taken, now.week.until);
  return { rows, ...(later.gaps ? { note: "Aldi Süd: some pages of the preview flyer could not be read." } : {}) };
}

/**
 * The offers of this week's flyer and, when it is published, of next week's. A refusal anywhere is `blocked` (the caller pauses the chain);
 * a limit, a cancel or a failed preview keeps what was read (`partial`).
 */
export async function fetchAldiSuedOffers(get: Get, today: string): Promise<ChainOutcome> {
  const urls: string[] = [ROOT_URL];
  let page: FlyerPage | null;
  let now: Read | null;
  const taken = new Set<string>();
  const read = emptyRead();
  try {
    const root = await get(ROOT_URL);
    page = root.status === 200 ? parseFlyerPage(root.text) : null;
    if (!page) return changed(urls, "Aldi Süd: the flyer page has no week, token or validity (page changed).");
    now = await readFlyer(page, get, urls, false, taken, read);
  } catch (e) {
    const failed = failedOutcome(e, urls);
    // A limit, a cancel or a lost connection in the middle of the flyer keeps the pages read so far; a refusal keeps nothing.
    if (failed.status === "blocked" || !read.products.length) return failed;
    return {
      status: "partial",
      products: read.products,
      urls,
      note: `Aldi Süd: the flyer was read only in part (${failed.status}).`,
    };
  }
  if (!now) return changed(urls, "Aldi Süd: the flyer has no readable page list (spreads.json).");
  if (!now.products.length) return changed(urls, "Aldi Süd: the flyer has no food offers.");
  const bad = implausibleShare(now.implausible, now.implausible + now.products.length);
  if (bad) return changed(urls, `Aldi Süd: ${bad}`);
  const products = [...now.products];
  let note = now.gaps ? "Aldi Süd: some pages of the flyer could not be read." : undefined;
  try {
    const next = await readPreview(page, get, urls, taken);
    products.push(...next.rows);
    note = note ?? next.note;
  } catch (e) {
    const failed = failedOutcome(e, urls);
    // A refusal of the preview ends everything: the chain is `blocked` and the current offers are not kept (as at Aldi Nord).
    if (failed.status === "blocked") return failed;
    note = note ?? `Aldi Süd: the preview flyer was not read (${failed.status}).`;
  }
  const week = offerWeek([page.week], today);
  return { status: note ? "partial" : "ok", products, urls, ...(note ? { note } : {}), ...(week ? { week } : {}) };
}

export const aldiSued: ChainSource = {
  id: "aldi-sued",
  name: "Aldi Süd",
  parser: "aldi-sued@1",
  hosts: [HOST],
  needsMarket: false,
  fetchOffers: (_market, get, today) => fetchAldiSuedOffers(get, today),
};
