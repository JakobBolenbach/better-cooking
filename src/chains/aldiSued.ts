// Aldi Süd, the offers (issue #238, ADR 0012 "Aldi Süd"): the digital flyer at https://prospekt.aldi-sued.de/ . The address redirects to the
// current week's flyer (`/kw49-26-op-mp/`); its page holds the `cacheToken` and the days of validity, `spreads.json` the page ranges, and
// `page/<range>/hotspots_data.json` the products (the retailer's llms.txt names these files as the source for structured offers). One flyer
// for all of Aldi Süd, so the chain has no market. About 20 requests and 1.5 MB for this week, as many again for next week's preview.
// Prices of a store can differ; the page says so, and the offers carry the fetch date. The flyer's "price before the offer" is an `earlier`
// row. Regular prices come from the product pages of www.aldi-sued.de, only for items of the list (aldiSuedRegular.ts, ADR 0012 addendum of
// 03.12.2026); the offers never ask that host, and a refusal of that host voids only the regular part (`regularApart`). Facts only: no descriptions, images or addresses. Parsers: aldiSuedData.ts, aldiSuedRows.ts.
// Tests: tests/chains/aldiSued.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import type { ChainOutcome, ChainSource, FetchedProduct, Gap, Get } from "./types";
import { addDays, changed, offerWeek, previewRows } from "./offerWeek";
import { isoDay } from "./common";
import {
  flyerUrl,
  hotspotsUrl,
  HOST,
  nextSlugs,
  parseFlyerPage,
  parseSpreadRanges,
  ROOT_URL,
  spreadsUrl,
  WWW_HOST,
  type FlyerPage,
} from "./aldiSuedData";
import { fetchAldiSuedRegular } from "./aldiSuedRegular";
import { parseHotspots } from "./aldiSuedRows";

const outsideNote = (n: number): string =>
  n
    ? `Aldi Süd: ${n === 1 ? "1 offer starts on a day that is not plausible for the flyer's week and was" : `${n} offers start on days that are not plausible for the flyer's week and were`} left out.`
    : "";

interface Read {
  products: FetchedProduct[];
  /** Page ranges whose file could not be read (a gap of the flyer). */
  gaps: number;
  seen: number;
  implausible: number;
  /** Offers left out because they start on a day outside the flyer's week. */
  outside: number;
}

const emptyRead = (): Read => ({ products: [], gaps: 0, seen: 0, implausible: 0, outside: 0 });

/**
 * What the bar is told with a hotspot file: the files still to come. This week's flyer is followed by next week's pages (not counted: `open`); next week's
 * flyer stops after `probe` files that have no priced product, so only those are sure until a product was seen.
 */
function hotspotHint(left: number, preview: boolean, probe: number, n: number, seen: boolean) {
  if (!preview) return { ahead: left, open: true as const };
  return probe && !seen && n < probe ? { ahead: Math.min(left, probe - 1 - n), open: true as const } : { ahead: left };
}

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
    const file = await get(url, hotspotHint(ranges.length - 1 - n, preview, probe, n, out.seen > 0));
    const parsed = file.status === 200 ? parseHotspots(file.text, page.week, preview, taken) : null;
    if (!parsed?.shaped) {
      out.gaps++;
      continue;
    }
    out.products.push(...parsed.products);
    out.seen += parsed.seen;
    out.implausible += parsed.implausible;
    out.outside += parsed.outside;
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
  // Only duplicates inside the preview are dropped while reading; the overlap with this week is left to previewRows, which renames it.
  const later = await readFlyer(page, get, urls, true, new Set(), emptyRead(), PREVIEW_PROBE);
  if (!later || implausibleShare(later.implausible, later.implausible + later.products.length))
    return { rows: [], note: "Aldi Süd: the preview flyer could not be read." };
  const rows = previewRows(later.products, taken, now.week.until);
  const note = [
    later.gaps ? "Aldi Süd: some pages of the preview flyer could not be read." : "",
    outsideNote(later.outside),
  ]
    .filter(Boolean)
    .join(" ");
  return { rows, ...(note ? { note } : {}) };
}

/** Where the flyer the address led to lies against today: its week and the rows' state. */
interface Timing {
  week?: { from: string; until: string };
  /** The flyer is next week's already: its rows are a preview, never this week's offers. */
  preview: boolean;
  note?: string;
  /** The note says that this week's offers are not all there (not set for a mere hint about next week). */
  gap?: Gap;
}

/**
 * Whether the flyer is this week's. The address leads to "the current flyer", but a CDN may still serve the old one on Monday morning, and
 * the new one may be online before Monday. A flyer that does not contain today (Sunday counts as its last day) says so in a note and its
 * week stays its own, so the note does not look fresh and the next tap fetches again (ADR "Offers are fresh").
 */
function weekTiming(page: FlyerPage, today: string): Timing {
  const day = isoDay(today);
  if (day && day < page.week.from)
    return {
      week: page.week,
      preview: true,
      note: `Aldi Süd: the flyer already is next week's (from ${page.week.from}).`,
    };
  if (day && day > addDays(page.week.until, 1))
    return {
      week: page.week,
      preview: false,
      gap: "oldFlyer",
      note: `Aldi Süd: this is last week's flyer (until ${page.week.until}); the new one is not published yet.`,
    };
  return { week: offerWeek([page.week], today), preview: false };
}

/** The timing of a flyer, with a note when it names days outside its week (the first day decides the week; never a page change). */
function timingOf(page: FlyerPage, today: string): Timing {
  const t = weekTiming(page, today);
  if (!page.outside.length) return t;
  const odd = `Aldi Süd: the flyer names days outside its week (${page.outside.join(", ")}); the first day decides the week.`;
  return { ...t, gap: t.gap ?? "missing", note: [t.note, odd].filter(Boolean).join(" ") };
}

const markPreview = (rows: FetchedProduct[], t: Timing): FetchedProduct[] =>
  t.preview ? rows.map((r) => ({ ...r, preview: true })) : rows;

/**
 * What a failed read leaves: only a cut (a limit or cancel is `partial`, a lost connection or timeout `offline`, as `watched` counts them)
 * keeps the pages read so far. A refusal, a too large answer (`changed`), a refused address or an unexpected error gives no rows (types.ts,
 * ChainOutcome).
 */
function partialFromCut(e: unknown, page: FlyerPage | null, read: Read, urls: string[], today: string): ChainOutcome {
  const failed = failedOutcome(e, urls);
  const cutShort = failed.status === "partial" || failed.status === "offline";
  if (!cutShort || !read.products.length || !page) return failed;
  const bad = implausibleShare(read.implausible, read.implausible + read.products.length);
  if (bad) return changed(urls, `Aldi Süd: ${bad}`);
  const t = timingOf(page, today);
  const note = [`Aldi Süd: the flyer was read only in part (${failed.status}).`, t.note, outsideNote(read.outside)]
    .filter(Boolean)
    .join(" ");
  return {
    status: "partial",
    gap: failed.gap ?? "connection",
    products: markPreview(read.products, t),
    urls,
    note,
    ...(t.preview ? { previewOnly: true } : {}),
    ...(t.week ? { week: t.week } : {}),
  };
}

/**
 * The offers of this week's flyer and, when it is published, of next week's. A refusal anywhere is `blocked` (the caller pauses the chain);
 * a limit, a cancel or a failed preview keeps what was read (`partial`, with the same week and the same plausibility check as a complete run).
 */
export async function fetchAldiSuedOffers(get: Get, today: string): Promise<ChainOutcome> {
  const urls: string[] = [ROOT_URL];
  let page: FlyerPage | null = null;
  let now: Read | null;
  const taken = new Set<string>();
  const read = emptyRead();
  try {
    const root = await get(ROOT_URL);
    page = root.status === 200 ? parseFlyerPage(root.text) : null;
    if (!page) return changed(urls, "Aldi Süd: the flyer page has no week, token or validity (page changed).");
    now = await readFlyer(page, get, urls, false, taken, read);
  } catch (e) {
    return partialFromCut(e, page, read, urls, today);
  }
  if (!now) return changed(urls, "Aldi Süd: the flyer has no readable page list (spreads.json).");
  if (!now.products.length) return changed(urls, "Aldi Süd: the flyer has no food offers.");
  const bad = implausibleShare(now.implausible, now.implausible + now.products.length);
  if (bad) return changed(urls, `Aldi Süd: ${bad}`);
  const t = timingOf(page, today);
  const products = markPreview(now.products, t);
  // Counted before next week's rows are added to `products`.
  const counted = now.products.length;
  const notes: string[] = [];
  // What makes this week incomplete; the notes about next week's flyer are only hints.
  const gaps: Gap[] = [];
  if (t.note) notes.push(t.note);
  if (t.gap) gaps.push(t.gap);
  if (now.gaps) {
    notes.push("Aldi Süd: some pages of the flyer could not be read.");
    gaps.unshift("unreadable");
  }
  if (now.outside) {
    notes.push(outsideNote(now.outside));
    gaps.push("missing");
  }
  // The flyer is already next week's: there is no next flyer to look for.
  if (!t.preview)
    try {
      const next = await readPreview(page, get, urls, taken);
      products.push(...next.rows);
      if (next.note) notes.push(next.note);
    } catch (e) {
      const failed = failedOutcome(e, urls);
      // A refusal of the preview ends everything: the chain is `blocked` and the current offers are not kept (as at Aldi Nord).
      if (failed.status === "blocked") return failed;
      notes.push(`Aldi Süd: the preview flyer was not read (${failed.status}).`);
    }
  const note = notes.join(" ");
  return {
    status: gaps.length ? "partial" : "ok",
    ...(gaps.length ? { gap: gaps[0] } : {}),
    products,
    urls,
    ...(note ? { note } : {}),
    ...(t.week ? { week: t.week } : {}),
    // Next week's flyer alone has nothing but preview rows: then they are what is counted.
    ...(t.preview ? { previewOnly: true } : { counted }),
  };
}

export const aldiSued: ChainSource = {
  id: "aldi-sued",
  name: "Aldi Süd",
  parser: "aldi-sued@1",
  hosts: [HOST, WWW_HOST],
  regularApart: true,
  needsMarket: false,
  fullRange: true,
  fetchOffers: (_market, get, today) => fetchAldiSuedOffers(get, today),
  fetchRegular: (_market, wanted, get, today) => fetchAldiSuedRegular(wanted, get, today),
};
