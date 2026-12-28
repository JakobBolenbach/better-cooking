// The contract between the fetch layer (src/priceFetch.ts) and the parsers of the retailers (src/chains/<chain>.ts), issue #238,
// ADR 0012 "Amended 01.12.2026: fetched prices". Types and one small error class only: no Obsidian, no network.
//
// How a chain module is written (read this before adding one):
// - A chain is one `ChainSource`. Everything it knows about a retailer's pages lives in its own file: addresses, markers, the shape
//   of the embedded JSON. Parsers are pure functions from text to `FetchedProduct[]`, tested with self-written fixtures that copy the
//   structure of the real page with invented products, plus hostile ones (script tags, pipes, `[[links]]`, line starts such as `# `).
// - A chain never calls `requestUrl`. It calls the `get` it is given. `get` checks the host allowlist (`ChainSource.hosts`) and
//   `isPublicAddress` for every address, runs the requests of a chain one at a time, gives a host one request at a time from all chains with a pause between requests to it (half a second in a fetch), applies
//   timeout, size cap, request limit and byte budget, and sends Obsidian's default User-Agent with no cookies and no other headers.
//   A chain must not try to get around a refusal (no other headers, cookies or addresses).
// - `get` resolves for every answer that a parser may read: any 2xx, and 404 or 410 (a page that is not there, for example next
//   week's offers that are not published yet). It throws `FetchFailure` for everything else: refusals ("blocked"), no connection,
//   timeout, a body over the cap, the run's limits, a cancel. A chain lets the failure end its work and turns it into the outcome
//   with `failedOutcome` (src/fetchStatus.ts): `blocked` is never retried, `limit` and `cancelled` give `partial` with what was read so far.
// - Every text from a page is untrusted: cap the length and strip control characters (`cleanText`, src/chains/common.ts), accept only
//   numbers and dates that pass `plausiblePrice` and `isoDay`, and build addresses only from fixed paths of the chain's own host.
//   `defuse` and escaping of pipes happen when a note is written, not here, but nothing a parser returns may carry markup or line breaks.
// - Facts only: no images, no image addresses, no descriptions.
// - No placeholder prices: a row has `price`, `appPrice` or both, and a number is only ever one that passed `plausiblePrice` (above 0).
//   A chain that shows only an app price returns `appPrice` and no `price`; a row with neither is dropped (and counts as implausible).
//   The writer and the plan never read a missing `price` as 0.
// - The outcome says which rows were read, not how they link to list items. The writer stores no item-to-product map: it writes each
//   `regular` row with its `page`. On the next run the caller derives `WantedItem.pages` for an item from the stored regular rows whose
//   product passes `productMatch(item name)` without the unit (at most `PAGES_PER_ITEM`; a chain checks a stored page with the same call, so the unit/shelf never decides whether a row is dropped). A chain reads these pages first
//   and searches only when none of them gave a price. Stored pages that are gone (404, 410) or empty (200 without a product record) do not
//   count toward the limit and come back in `gone`; so do pages whose product no longer matches, but only in a complete run in which another page fit (drift guard); never a page that gave a row for some item, so one item can cost up to twice
//   `PAGES_PER_ITEM` page requests. A page that fits an item but showed an offer price gives no row and is searched
//   again next time.
// - How `ChainStatus` maps to the results of the ADR ("When", "Per-store state", "Errors"): `ok` is ok; `blocked`, `changed` and `offline`
//   are the results of the same name (rows: none); `error` is a bug (rows: none); `partial` is ok with a gap that the user can retry
//   (a limit, a cancel, a timeout or lost connection on one product page, the unreadable preview of next week) and is stored like ok. A
//   refusal anywhere in a run, the preview included, is `blocked`, never `partial`: the caller pauses the store for 7 days and
//   fetches nothing automatically until then. After a refusal `get` throws `blocked` for every later request to that host in the run.
// - Prices are euros as numbers, dates are ISO days ("2026-12-01"), `today` is the device's day, passed in so a parser stays pure.

/** The chains the plugin knows. The id is what the Stores note and the prices note store (`Chain`, front matter `chain`). */
export type ChainId =
  "aldi-nord" | "aldi-sued" | "penny" | "kaufland" | "globus" | "fristo" | "lidl" | "edeka" | "rewe";

/**
 * A product as a retailer shows it, reduced to facts. The prices note and the matcher read it; they never see the page.
 * `kind: "offer"` is a price with a validity window; `kind: "regular"` is the normal price of a product, seen on `today`.
 */
export interface FetchedProduct {
  /** The chain's own id of the product (article number, offer id); stable between fetches, unique within one kind of one outcome. */
  id: string;
  /** The product name as shown, without brand where the chain gives the brand separately. Plain text, at most 120 characters. */
  title: string;
  brand?: string;
  /** Euros, above 0. The price a customer pays without a card or app; absent when the chain shows only an app or card price (then `appPrice` is set). Never 0. */
  price?: number;
  /** Price that needs the retailer's app or card (Penny app, Kaufland Card), when the chain shows one. A row has `price` or `appPrice` or both. */
  appPrice?: number;
  /** The pack as the page writes it ("500-g-Packung", "je 1,5-kg-Netz"); read later by `packAmount` (src/packText.ts). */
  sizeText?: string;
  /** The retailer's unit price as text ("2,22 EUR/kg"); the cross-check for `sizeText`. */
  unitPriceText?: string;
  /** Deposit in euros for one pack as the price covers it (a crate of 20 bottles: one crate deposit); shown ("+ 2,40 € Pfand", times the packs in the plan), never added to `price`. */
  deposit?: number;
  /** First and last day of an offer (ISO). Offers only. */
  from?: string;
  until?: string;
  /** The struck-through "statt" price of an offer, never a manufacturer's suggested price. Stored later as an `earlier` row. */
  earlier?: number;
  /** The chain's own category, only to drop non-food. Plain text. */
  category?: string;
  kind: "offer" | "regular";
  /** An offer that comes from the page for next week (a preview); it never makes the offers of the current week fresh. */
  preview?: boolean;
  /** The product page as a path on the chain's host ("/produkt/zwiebeln-rot-123.html"); regular prices only, so a refresh needs no search. */
  page?: string;
  /** The key of the list item that asked for this regular row (`WantedItem.key`), when the chain knows it; never written to a note. */
  item?: string;
}

/** A store of a chain that needs one (Penny, Kaufland, Globus); `null` is passed for chains without markets (Aldi Nord). */
export interface Market {
  chain: ChainId;
  /** The chain's market id, as written to `- Market:`. */
  id: string;
  /** Name, street and town for the user to pick from. Plain text. */
  label: string;
  zip?: string;
  town?: string;
  /** Selling region where the chain prices by region (Penny). */
  region?: string;
  /** Penny: the selling region of next week when the chain moves the market to another one; the preview is then not read. */
  nextRegion?: string;
  /** The store's own name where the list gives one ("Kaufland Hamm-Mitte"); the label is built from it. Plain text. */
  name?: string;
  /** Street and house number where the list gives them. Plain text. */
  street?: string;
  /**
   * The place of the market in degrees (WGS 84, 5 decimals, inside Germany), where the chain's own list gives a plausible one (Penny, Kaufland,
   * Aldi Nord, Fristo, Lidl's store list). Only the downloaded list carries them; the radius search (src/radiusSearch.ts) writes them to the stops table (ADR 0012 D4, D5).
   */
  lat?: number;
  lon?: number;
}

/** What "Find stores" gives back: the markets to pick from, and a hint when the query was too vague. */
export interface MarketSearch {
  markets: Market[];
  /** A town name (without postcode) that exists in several postcode regions: the UI asks for the postcode ("Please give a postcode"). */
  ambiguous?: boolean;
  /** Results the chain's search showed but that cannot be used (EDEKA: no market page or no offer page); the UI says how many were left out. */
  skipped?: number;
}

/** A list item whose regular price is wanted. */
export interface WantedItem {
  /** The key of the buy name (words of the name and of its alternatives, see `wantedOf`); outcomes and remembered misses refer to it. */
  key: string;
  /** The buy name (src/buyName.ts): the item's name without preparation words, matched against product names. */
  name: string;
  /** Other buy names to try when `name` finds nothing ("normale Walnusskerne" for "schwarze Walnusskerne"), in order. */
  alt?: string[];
  /** The name as the list writes it: the key of the product choices of the Stores note (`ingredientKey`), not used for matching. */
  listName?: string;
  /** The unit of the need ("g", "ml", "Stück"); only used to prefer products of a fitting kind. */
  unit?: string;
  /** The container of the need ("Dose", "Glas"), from its line or its name ("Kichererbsen, aus der Dose"): tells tinned goods from fresh ones. For a packet of yeast ("1 Päckchen Hefe") it carries the packet unit instead: the dry bag, not a fresh cube. */
  container?: string;
  /** Product pages stored from earlier fetches (paths, at most `PAGES_PER_ITEM`): read them directly, search only if none gave a price. */
  pages?: string[];
}

/** What a run of one chain ended with. */
export type ChainStatus =
  /** Everything wanted was read. */
  | "ok"
  /** Some of it was read; `note` says what is missing (a limit was reached, the run was cancelled, a part failed). */
  | "partial"
  /** The chain refused the request (401, 403, 429, 503, a challenge page). Never retried, never worked around. */
  | "blocked"
  /** The page no longer has the expected shape or far fewer products than before; nothing is written. */
  | "changed"
  /** No connection, timeout or a server error. */
  | "offline"
  /** Anything unexpected (a bug); nothing is written. */
  | "error";

/** Why a run is `partial`, as a code the line of the run words (the `note` is English and for the log). */
export type Gap =
  /** The limit of requests or bytes of one run was reached. */
  | "limit"
  | "cancelled"
  /** A lost connection, a timeout or no usable answer on a part. */
  | "connection"
  /** Single pages or answers could not be read. */
  | "unreadable"
  /** Single details are missing (prices without the app, a validity, a day that does not fit). */
  | "missing"
  /** The flyer read is last week's; the new one is not published yet. */
  | "oldFlyer";

export interface ChainOutcome {
  status: ChainStatus;
  /** `partial` only: why. */
  gap?: Gap;
  /**
   * The rows to write. One rule for every chain and for the caller (PR 6): `products` and `misses` are filled only for `ok` and
   * `partial` (a limit, a cancel, a timeout on a product page; `partial` rows are valid, the missing part is in `note`). `blocked`, `changed`, `offline` and `error`
   * carry no rows, even if some were read before: nothing is written for them (ADR "Errors"). `failedOutcome` returns them empty.
   */
  products: FetchedProduct[];
  /** `offline` only: why the part did not get through, for the line of the run (`offline`: no answer at all, `server`: a 5xx, `timeout`: no answer in time). */
  failure?: "offline" | "server" | "timeout" | "unexpected";
  /** `offline` and `error` only: the short sanitized cause of the failure for the note's `error:` field (src/fetchCause.ts); never a page's text or an address. */
  cause?: string;
  /** `error` only: the market's own page or search is gone (404, 410), so the line of the run says to search for the market again instead of "something went wrong". */
  marketGone?: true;
  /** Addresses read, in order (for the prices note's `sources`). */
  urls: string[];
  /** One short, plain line for the user and the log (English, no markup); never a page's text. */
  note?: string;
  /** Offers: the first and last day of the current week's offers (ISO), for the note's front matter. */
  week?: { from: string; until: string };
  /** Offers: every row is next week's (the address already led to the next flyer). The caller keeps fresh offers of the current week instead of replacing them. */
  previewOnly?: boolean;
  /** Regular prices: keys of the `WantedItem`s for which no product was found (remembered as misses for 30 days). */
  misses?: string[];
  /** Regular prices: stored product pages (paths) that answered 404 or 410, answered 200 without any product record, or (complete run with another fitting page only) no longer match their item by name; the caller drops their rows, and a page that is in `products` is never in `gone`. */
  gone?: string[];
  /** Offers: the id of the document the rows were read from (Lidl: the flyer's slug); the note remembers it (`flyer`) so that an unchanged one is not read again. */
  docId?: string;
  /** Offers: rows of the document that were read but not kept, because their layout or price could not be trusted (Lidl); shown in the run's line and written to the note's `dropped`. */
  dropped?: number;
  /** Offers: the document that was downloaded and read in this run as "id@parser" (Lidl), also when nothing of it was kept; the note remembers it (`tried`) so that a flyer that was read and discarded is not downloaded again by every tap. */
  tried?: string;
  /** Offers: the document is the one the note holds already; nothing was downloaded, `products` is empty and the stored offers stay (their fetch time moves on). */
  same?: boolean;
  /**
   * Offers, for the summary line: why a big document was not read (Lidl): `readBefore` (read and not accepted earlier this week), `second` (the run reads
   * one file and another store's file came first), `busy` (the earlier download still runs), `noFlyer` (no flyer is listed for today), and the budget of
   * the day (src/largeBudget.ts): `spentBody` (a body arrived today), `spentRefused` (the host refused), `spentTooLarge` (over the size cap), `spentTwice`
   * (two transfers ended without a body), and `spentHeld` (the last transfer of this file was left unfinished: the automatic fetch does not try it again, a tap does).
   */
  docState?: DocState;
  /**
   * Offers: the rows of the whole page when the offers are few (Fristo: two highlights, sometimes none, beside about 20 permanent prices).
   * The count test (at least 5 rows, 30 % of the last count) and the note's baseline use this number instead of `products.length`.
   * Aldi Nord, Aldi Süd and Penny: this week's rows without next week's preview, so that a run without a preview is compared like with like.
   */
  counted?: number;
  /**
   * Regular prices, a chain without an offers page (REWE): shelf prices below the regular price today, `kind: "offer"`, valid on `today` only (`from` and `until` are
   * `today`). They are not part of `products` (so they never become regular rows); the writer keeps them as offer rows of the note until the day is over.
   */
  dayOffers?: FetchedProduct[];
  /** Regular prices: `products` is the chain's whole list for this market (a full read, status `ok`); earlier regular rows that are not in it leave the note. */
  complete?: boolean;
  /** Offers: regular rows (`FetchedProduct.id` and price) that the page showed again in this read (Fristo: its permanent prices); the seen day of a stored row with the same price is renewed so the note's baseline for the whole list stays fresh. */
  seenAgain?: { id: string; price: number }[];
  /** Regular prices: keys of the wanted items whose answer was read in this run (REWE, Globus), so that a run cut at a limit or by a cancel, or one that asked nothing, clears the remembered misses of those only (#483). Set, it counts for `ok` runs too. */
  asked?: string[];
  /** Regular prices: keys of items whose page showed an offer price or no price today (no row, no miss): remembered as a short miss (7 days), so that they do not use the budget of every run and the items behind them come to be read. */
  later?: string[];
}

/** Why a big document was not read, for the line of the summary. */
export type DocState =
  | "readBefore"
  | "second"
  | "busy"
  | "noFlyer"
  | "spentBody"
  | "spentRefused"
  | "spentTooLarge"
  | "spentTwice"
  | "spentHeld";

/** What `get` hands back: the answer of an accepted request. */
export interface FetchResponse {
  status: number;
  text: string;
  /** Header names in lower case. */
  headers: Record<string, string>;
  /** The body size in bytes as read. */
  bytes: number;
}

export interface GetOptions {
  /** The most this one request may take, ms; unset: the client's own limit (30 s). Only a request that is known to be slow asks for more (Overpass, #660). */
  timeoutMs?: number;
  /** The request is a product page: it counts against the per-run limit of product pages. */
  product?: boolean;
  /**
   * A hint for the progress, nothing else: this many requests of the chain are known to follow this one (Penny: the other category pages, Aldi Süd: the other
   * hotspot files). The bar shows "n of N" from it; a hint that proves too low is dropped, not trusted.
   */
  ahead?: number;
  /** With `ahead`: more requests follow beyond those, and their number is not known (so no time left is estimated). */
  open?: true;
}

/**
 * The only way a chain reaches the network (see the head of this file). The caller makes one guarded fetch (`createPriceGet`) per chain
 * and run and gives the chain its `get` (offers) and `budget(bytes)` (regular prices): the pause per host, the request limit of 100 and the
 * end after a timeout then hold for the chain as a whole.
 */
export type Get = (url: string, options?: GetOptions) => Promise<FetchResponse>;

/** The size cap of the one binary file of a run (Lidl's flyer PDF, 67 to 83 MB in December 2026). */
export const MAX_BINARY_BYTES = 100 * 1024 * 1024;

/** What `getBinary` hands back: the body as bytes, held in memory by the caller only as long as it reads them. */
export interface BinaryResponse {
  status: number;
  headers: Record<string, string>;
  data: ArrayBuffer;
  /** The body size in bytes. */
  bytes: number;
}

/**
 * The guarded fetch for one big binary file (a PDF, Lidl's flyer): the same checks as `Get` (host allowlist, public address, one request at a
 * time, pause per host, cancel) with its own size cap, timeout and byte budget. The bytes are never written anywhere (ADR 0012, "fetched prices").
 */
export type GetBinary = (url: string) => Promise<BinaryResponse>;

/** One text item of a PDF page as pdf.js gives it: top-left origin (`y` grows downwards), font size in `height`. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName: string;
  /** The page number, from 1. */
  page: number;
}

/** The text items of a PDF, page by page. The reader frees the document before it returns; nothing of the file stays. */
export type PdfReader = (data: ArrayBuffer) => Promise<TextItem[][]>;

/** What the note says about the chain's document: `flyer` (the id the offers were read from), `offers` (how many rows the note holds) and `tried` (the last document read, "id@parser"). */
export interface KnownDocument {
  flyer?: string;
  offers?: number;
  tried?: string;
}

/** What a run gives a chain beyond `get`: for chains that read a big document. */
export interface OfferExtras {
  /** `flyer` of the note that this run starts from: when the chain's current document has this id, nothing is downloaded. */
  known?: KnownDocument;
  binary?: GetBinary;
  pdf?: PdfReader;
  /** Reports where a long read is: the download of the file (with the size the flyer states, in MB, and the last day of the flyer's week), the reading of it, and that the reading is over (the text was read). */
  stage?: (stage: "download" | "read" | "done", mb?: number, until?: string) => void;
}

/** Why `get` did not return an answer. */
export type FailKind =
  /** A refusal: 401, 403, 429, 503, `cf-mitigated`, a challenge or "access denied" page. */
  | "blocked"
  /** No connection, or an answer that cannot be read. */
  | "offline"
  /** The server answered with an error (a 5xx that is no refusal): reachable, but not serving (Overpass at capacity, a gateway error). For a run of the price fetch it is `offline`; the store search names it apart. */
  | "server"
  | "timeout"
  /** The body is over the size cap and was discarded. */
  | "tooLarge"
  /** The run's request, product page or byte budget is spent. */
  | "limit"
  | "cancelled"
  /** Another big download to the same host is still running in the background (after a cancel or a timeout); none is started on top of it. */
  | "busy"
  /** The run has read its one big file already; this one waits for the next tap. */
  | "another"
  /** The file is spent for today (a body arrived, a refusal, over the cap, two transfers without a body); the message says which (src/largeBudget.ts). Nothing was requested. */
  | "spent"
  /** The address is not allowed (host not on the chain's list, not public, not https). A bug in a chain module. */
  | "refused"
  /** The site answered, but not with what was asked for: a 2xx that is no PDF, a status that was not followed (3xx), a store list without stores. Not a lost connection; for a run it is `offline` (as before) with its own line. */
  | "unexpected";

export class FetchFailure extends Error {
  constructor(
    readonly kind: FailKind,
    message: string,
    readonly url?: string,
    /** The sanitized cause of a lost connection (`net::ERR_…`), for the note's `error:` field. */
    readonly detail?: string,
  ) {
    super(message);
    this.name = "FetchFailure";
  }
}

/** A page or list that was read but has not the shape the parser knows: the run ends `changed` (failedOutcome), never as an empty result. */
export class PageChanged extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PageChanged";
  }
}

/** A chain. `get` is the guarded fetch of this chain (its hosts are the allowlist), `today` the device's day (ISO). */
export interface ChainSource {
  id: ChainId;
  /** Display name ("Aldi Nord"). */
  name: string;
  /** The parser's version ("aldi-nord@1"), written to the prices note; raise it with every parser fix and when the parser's output changes: it ends a pause after a changed page and resets the 30 % baseline. */
  parser: string;
  /** The hosts the chain may reach; exact names, https only. The README's "Network use" lists them. */
  hosts: string[];
  /** The chain's offers and prices depend on the market (a store); false for national chains. */
  needsMarket: boolean;
  /**
   * The chain publishes no list of its stores, only a search by postcode (REWE) or by postcode or place (EDEKA), owner decision 15.12.2026, #645: the radius search
   * (src/radiusRead.ts) asks it once per search with the postcode of the place (`findMarkets`) and keeps the markets inside the radius, so it is ticked like the others.
   * It is a chain of its own kind: the answer is about the markets around the postcode only, so a result is never taken as the whole list.
   */
  byPostcode?: true;
  /**
   * The chain is a full-range grocer (every chain but Fristo, a drinks market): it sells the usual items of a list even where its price is not known, so a plan
   * with one of its stores counts such an item at its stand-in instead of as missing (src/shopVariants.ts `unbought`, ADR 0016, owner decision P4 of 07.12.2026).
   */
  fullRange?: true;
  /** The chain publishes no offers page (REWE): `fetchOffers` is never called, only the regular prices of list items are read (and prices below the regular one as `dayOffers`). */
  noOffers?: true;
  /**
   * The chain costs one request per due item (REWE, ADR 0018): every due item is asked in one run up to the general limit of requests per chain and run (src/priceFetch.ts),
   * the items without any known price for this chain first, then those with the oldest price, so a run that stops early (a refusal, a cancel, the limit) has asked the neediest ones.
   */
  perItem?: true;
  /** The chain's offers come as one big file (Lidl's PDF, about 70 to 85 MB), read in the normal fetch under the budget of the day (`fetchOffers` gets `OfferExtras.binary`). */
  large?: true;
  /** Markets for a postcode or town; only called on the user's "Find stores". Throws `FetchFailure`, or `PageChanged` when the list has not the expected shape (an empty result is only for a query that fits no market). */
  findMarkets?(query: { zip?: string; town?: string }, get: Get): Promise<MarketSearch>;
  /** One market of the chain's whole list by its id, wherever it is (no postcode filter, no cut to a few); undefined when the list lacks it. Same failures as `findMarkets`. */
  findMarketById?(id: string, get: Get): Promise<Market | undefined>;
  /** The current offers (and next week's preview where the chain publishes one). */
  fetchOffers(market: Market | null, get: Get, today: string, extras?: OfferExtras): Promise<ChainOutcome>;
  /**
   * The regular prices come from another host than the offers (Aldi Süd: the product pages of www.aldi-sued.de beside the flyer host), so that
   * a refusal or a changed page there voids only the regular part: the offers of the same run stay, and the regular part is not asked
   * again for 7 days (`CatalogHeader.regularHold`; "Fetch again" asks anyway). Regular rows that equal a current flyer offer are not kept.
   */
  regularApart?: true;
  /** Regular prices for list items; absent for chains that publish none. */
  fetchRegular?(market: Market | null, wanted: WantedItem[], get: Get, today: string): Promise<ChainOutcome>;
}
