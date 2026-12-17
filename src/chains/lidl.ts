// Lidl (issue #238, ADR 0012 "fetched prices"): the offers of the weekly flyer PDF, by offer region. A store's region comes from Lidl's own store
// list (`Market.region`, "0" for a store without one: the national flyer). The run reads the overview JSON (14 KB), picks the weekly "Aktionsprospekt" of the
// current week for the region, and compares its slug with the one the note remembers: when it is the same nothing is downloaded (once per region
// and week). Otherwise it reads the flyer JSON, downloads the PDF as bytes (67 to 83 MB, no partial download possible; own size cap, timeout and byte
// budget in src/priceFetch.ts), lets Obsidian's pdf.js read the text (src/pdfText.ts) and frees the bytes; only the parsed rows go on (lidlRows.ts). The PDF is
// never stored. Lidl hides the download button of its viewer (`enableDownload: false`) although the file address is public; the owner decided to read it
// (ADR 0012). The flyer is read in the normal price fetch like any chain's offers, under the budget of the day (`large`, src/largeBudget.ts). Regular prices: none (the
// flyer is the only source). Sent to Lidl: the town for the store search (an address path), nothing else; the postcode never leaves the device.
// Tests: tests/chains/lidlFetch.test.ts, tests/fetchLidlService.test.ts.

import { hasOfferRegion } from "./lidlPayload";
import { changed } from "./offerWeek";
import { type FlyerEntry, flyerUrl, OVERVIEW_URL, parseFlyerFile, parseOverview, pickFlyer } from "./lidlFlyer";
import { findLidlMarkets, HOST as TOWN_HOST } from "./lidlMarkets";
import { droppedCount, parseFlyer, summaryNote } from "./lidlRows";
import {
  FetchFailure,
  MAX_BINARY_BYTES,
  type ChainOutcome,
  type ChainSource,
  type Get,
  type Market,
  type OfferExtras,
  type TextItem,
} from "./types";

const PARSER = "lidl@1";
export const HOSTS = [TOWN_HOST, "endpoints.leaflets.schwarz", "assets.leaflets.schwarz"];

const NO_MARKET: ChainOutcome = {
  status: "error",
  products: [],
  urls: [],
  note: "Lidl: the store has no offer region; search for it again.",
};

/** The offer region of a market: its code, "0" (national) when it has none that reads as one. */
const regionOf = (market: Market | null): string => (hasOfferRegion(market?.region) ? (market?.region ?? "0") : "0");

/** The checks that end a run before any download: a flyer read already, a flyer read before and not accepted. */
function checkBeforeDownload(
  entry: FlyerEntry,
  week: { from: string; until: string },
  tried: string,
  extras: OfferExtras,
  urls: string[],
): ChainOutcome | null {
  const known = extras.known;
  // Unchanged: the note holds this flyer's offers, read by this parser. A flyer read before and not accepted (too few rows, no offer, no text) is not
  // downloaded again by every tap either (a forced fetch does not either: only another parser version, which changes `tried`, reads it anew); one whose offers are gone from the note is.
  if (known?.flyer === entry.slug && known.tried === tried && (known.offers ?? 0) > 0)
    return {
      status: "ok",
      products: [],
      urls,
      week,
      docId: entry.slug,
      same: true,
      note: "Lidl: this week's flyer was read already.",
    };
  if (known?.tried === tried && known.flyer !== entry.slug)
    return {
      status: "partial",
      products: [],
      urls,
      week,
      docState: "readBefore",
      note: "Lidl: this flyer was read before and gave no usable offers; it is not downloaded again. A new version of Better Cooking that reads flyers differently tries it again.",
    };
  return null;
}

/**
 * The offers of the flyer for the market's region. `extras.binary` and `extras.pdf` are needed to read a flyer; `extras.known.flyer` is the slug the note
 * holds. A flyer that is unchanged gives `same` (nothing downloaded). A page or file of the wrong shape is `changed`; failures of `get` are thrown.
 */
export async function fetchLidlOffers(
  market: Market | null,
  get: Get,
  today: string,
  extras: OfferExtras = {},
): Promise<ChainOutcome> {
  if (!market) return { ...NO_MARKET };
  const region = regionOf(market);
  const urls: string[] = [OVERVIEW_URL];
  const overview = await get(OVERVIEW_URL);
  const entries = overview.status === 200 ? parseOverview(overview.text) : null;
  if (!entries?.length) return changed(urls, "Lidl: the list of flyers could not be read.");
  const pick = pickFlyer(entries, region, today);
  if (pick.kind === "none") {
    const next = pick.next ? ` The next one starts on ${pick.next}.` : "";
    return {
      status: "partial",
      products: [],
      urls,
      docState: "noFlyer",
      note: `Lidl: no flyer is listed for this week.${next}`,
    };
  }
  const { entry } = pick;
  const week = { from: entry.from, until: entry.until };
  const tried = `${entry.slug}@${PARSER}`;
  const early = checkBeforeDownload(entry, week, tried, extras, urls);
  if (early) return early;
  const fallback = pick.fallback ? "Lidl: the store's region has no flyer this week; the national one is used. " : "";
  if (!extras.binary || !extras.pdf)
    return { status: "error", products: [], urls, note: "Lidl: no way to read the flyer." };
  return readFlyer(entry.slug, pick.fallback ? "0" : region, week, urls, fallback, get, tried, {
    binary: extras.binary,
    pdf: extras.pdf,
    stage: extras.stage,
  });
}

type Reading = Required<Pick<OfferExtras, "binary" | "pdf">> & Pick<OfferExtras, "stage">;

/** The flyer JSON, the download, the text, the rows. The bytes are dropped as soon as the text is read. */
async function readFlyer(
  slug: string,
  region: string,
  week: { from: string; until: string },
  urls: string[],
  fallback: string,
  get: Get,
  tried: string,
  io: Reading,
): Promise<ChainOutcome> {
  const jsonUrl = flyerUrl(slug, region);
  urls.push(jsonUrl);
  const json = await get(jsonUrl);
  const file = json.status === 200 ? parseFlyerFile(json.text) : null;
  if (!file) return changed(urls, "Lidl: the flyer names no file that can be read.");
  // The size is checked before the file is asked for (`requestUrl` cannot abort): a flyer that states none is not downloaded.
  if (file.size === undefined) return changed(urls, "Lidl: the flyer states no size, so it is not downloaded.");
  if (file.size > MAX_BINARY_BYTES) return changed(urls, "Lidl: the flyer is larger than the limit.");
  urls.push(file.pdfUrl);
  let pages: TextItem[][] | "gone";
  try {
    pages = await textOf(file.pdfUrl, file.size, week.until, io);
  } catch (e) {
    if (e instanceof FetchFailure) throw e;
    // The reader failed (memory, worker): the flyer was not read, so it is no flyer "read before and not accepted" (no `tried`); the day's budget still holds the file for today.
    return { status: "error", products: [], urls, note: "Lidl: the text of the flyer could not be read." };
  }
  if (pages === "gone") return changed(urls, "Lidl: the flyer file is not there.");
  const rows = parseFlyer(pages, week);
  if (rows.kept === 0)
    return { ...changed(urls, `Lidl: no offer of the flyer could be read. ${summaryNote(rows)}`), tried };
  const dropped = droppedCount(rows);
  return {
    status: "ok",
    products: rows.products,
    urls,
    week,
    docId: slug,
    tried,
    dropped,
    note: `${fallback}${summaryNote(rows)}`,
  };
}

/**
 * The text items of the PDF at `url`. The downloaded bytes exist only inside this function: they go to the reader, which frees its document, and no
 * reference to them is returned or kept, so nothing of the file outlives the call. "gone" for an answer that is not the file.
 */
async function textOf(url: string, bytes: number, until: string, io: Reading): Promise<TextItem[][] | "gone"> {
  io.stage?.("download", Math.max(1, Math.round(bytes / 1_000_000)), until);
  const res = await io.binary(url);
  if (res.status !== 200) return "gone";
  io.stage?.("read");
  const pages = await io.pdf(res.data);
  // The text was read: the file is no longer held for a crash while reading.
  io.stage?.("done");
  return pages;
}

export const lidl: ChainSource = {
  id: "lidl",
  name: "Lidl",
  parser: PARSER,
  hosts: HOSTS,
  needsMarket: true,
  fullRange: true,
  large: true,
  findMarkets: findLidlMarkets,
  fetchOffers: (market, get, today, extras) => fetchLidlOffers(market, get, today, extras),
};
