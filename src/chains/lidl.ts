// Lidl (issue #238, ADR 0012 "fetched prices"): the offers of the weekly flyer PDF, by offer region. A store's region comes from Lidl's own store
// list (`Market.region`, "0" for a store without one: the national flyer). The run reads the overview JSON (14 KB), picks the weekly "Aktionsprospekt" of the
// current week for the region, and compares its slug with the one the note remembers: when it is the same nothing is downloaded (once per region
// and week). Otherwise it reads the flyer JSON, downloads the PDF as bytes (67 to 83 MB, no partial download possible; own size cap, timeout and byte
// budget in src/priceFetch.ts), lets Obsidian's pdf.js read the text (src/pdfText.ts) and frees the bytes; only the parsed rows go on (lidlRows.ts). The PDF is
// never stored. Lidl hides the download button of its viewer (`enableDownload: false`) although the file address is public; the owner decided to read it
// (ADR 0012). A flyer is read only on the user's explicit tap with the size shown first (`large`), never in an automatic fetch. Regular prices: none (the
// flyer is the only source). Sent to Lidl: the town for the store search (an address path), nothing else; the postcode never leaves the device.
// Tests: tests/chains/lidlFetch.test.ts, tests/fetchLidlService.test.ts.

import { hasOfferRegion } from "./lidlPayload";
import { changed } from "./offerWeek";
import {
  type FlyerEntry,
  flyerUrl,
  OVERVIEW_URL,
  parseFlyerFile,
  parseOverview,
  pickFlyer,
  slugWeek,
} from "./lidlFlyer";
import { findLidlMarkets, HOST as TOWN_HOST } from "./lidlMarkets";
import { droppedCount, parseFlyer, summaryNote } from "./lidlRows";
import {
  FetchFailure,
  MAX_BINARY_BYTES,
  type ChainOutcome,
  type ChainSource,
  type Get,
  type FlyerSize,
  type Market,
  type OfferExtras,
  type TextItem,
} from "./types";

const PARSER = "lidl@1";
export const HOSTS = [TOWN_HOST, "endpoints.leaflets.schwarz", "assets.leaflets.schwarz"];
/** The size the confirmation names ("about 70 MB"); the flyers of December 2026 were 67 to 83 MB. */
export const APPROX_MB = 70;

const NO_MARKET: ChainOutcome = {
  status: "error",
  products: [],
  urls: [],
  note: "Lidl: the store has no offer region; search for it again.",
};

/** The offer region of a market: its code, "0" (national) when it has none that reads as one. */
const regionOf = (market: Market | null): string => (hasOfferRegion(market?.region) ? (market?.region ?? "0") : "0");

/** The checks that end a run before any download: another flyer than the one asked about, a flyer read already, a flyer read before and not accepted. */
function checkBeforeDownload(
  entry: FlyerEntry,
  week: { from: string; until: string },
  tried: string,
  extras: OfferExtras,
  urls: string[],
): ChainOutcome | null {
  // The question named one flyer; another one is listed now (the week turned, Lidl swapped the entry): nothing is downloaded, the user asks again.
  if (extras.flyer !== undefined && extras.flyer !== entry.slug)
    return {
      status: "partial",
      products: [],
      urls,
      docState: "flyerChanged",
      note: "Lidl: the flyer changed since the question; nothing was downloaded.",
    };
  const known = extras.known;
  // Unchanged: the note holds this flyer's offers, read by this parser. A flyer read before and not accepted (too few rows, no offer, no text) is not
  // downloaded again by every tap either (only a forced fetch, which passes no `known`, reads it anew); one whose offers are gone from the note is.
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
      note: "Lidl: this flyer was read before and gave no usable offers; it is not downloaded again. Use read the flyer again to read it anew.",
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
    pages = await textOf(file.pdfUrl, io);
  } catch (e) {
    if (e instanceof FetchFailure) throw e;
    return { ...changed(urls, "Lidl: the text of the flyer could not be read."), tried };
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
async function textOf(url: string, io: Reading): Promise<TextItem[][] | "gone"> {
  io.stage?.("download");
  const res = await io.binary(url);
  if (res.status !== 200) return "gone";
  io.stage?.("read");
  return io.pdf(res.data);
}

/**
 * The size of the flyer a run would download, from the overview and the flyer JSON (both small; nothing big is requested): what the question before
 * the download names. Throws `FetchFailure` as `get` does.
 */
export async function flyerSize(market: Market | null, get: Get, today: string): Promise<FlyerSize> {
  if (!market) return { kind: "unreadable" };
  const region = regionOf(market);
  const overview = await get(OVERVIEW_URL);
  const entries = overview.status === 200 ? parseOverview(overview.text) : null;
  if (!entries?.length) return { kind: "unreadable" };
  const pick = pickFlyer(entries, region, today);
  if (pick.kind === "none") return { kind: "none" };
  const json = await get(flyerUrl(pick.entry.slug, pick.fallback ? "0" : region));
  const file = json.status === 200 ? parseFlyerFile(json.text) : null;
  if (!file) return { kind: "unreadable" };
  if (file.size === undefined) return { kind: "unsized" };
  if (file.size > MAX_BINARY_BYTES) return { kind: "tooLarge", bytes: file.size };
  return { kind: "size", bytes: file.size, file: file.pdfUrl, slug: pick.entry.slug };
}

export const lidl: ChainSource = {
  id: "lidl",
  name: "Lidl",
  parser: PARSER,
  hosts: HOSTS,
  needsMarket: true,
  fullRange: true,
  large: { mb: APPROX_MB, weekOf: slugWeek, size: flyerSize },
  findMarkets: findLidlMarkets,
  fetchOffers: (market, get, today, extras) => fetchLidlOffers(market, get, today, extras),
};
