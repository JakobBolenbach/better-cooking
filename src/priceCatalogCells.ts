// Words, limits and cell checks of the fetched-prices note (issue #238, ADR 0012 "Amended 01.12.2026: fetched prices", Storage): the
// headings and column headers in both languages (read both, write the note language), and one validator per kind of cell. Everything in
// such a note is untrusted text (a retailer's page, a sync merge, a hand edit): a value is accepted only in the exact form checked here,
// a text is cut and made one line. The note is machine-written, so numbers and dates have one fixed form (a point as decimal separator,
// ISO days). Pure, no Obsidian. Used by src/priceCatalog.ts. Tested in tests/priceCatalog.test.ts.

import { parseDateInput } from "./dates";
import { cutText, oneLine } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { parseAmount } from "./shopAmount";
import { headerLookup, readCell } from "./storesCells";

export const OFFER_COLUMNS = [
  "product",
  "brand",
  "price",
  "appPrice",
  "amount",
  "unitPrice",
  "deposit",
  "from",
  "until",
  "id",
] as const;
export const REGULAR_COLUMNS = [
  "product",
  "brand",
  "price",
  "amount",
  "unitPrice",
  "deposit",
  "seen",
  "kind",
  "id",
  "page",
] as const;
export type OfferColumn = (typeof OFFER_COLUMNS)[number];
export type RegularColumn = (typeof REGULAR_COLUMNS)[number];

/** Columns a table cannot be read without; the others may be missing. */
export const OFFER_REQUIRED: readonly OfferColumn[] = ["product", "price", "from", "until", "id"];
export const REGULAR_REQUIRED: readonly RegularColumn[] = ["product", "price", "seen", "kind", "id"];

export const OFFER_HEADERS: Record<NoteLang, Record<OfferColumn, string>> = {
  en: {
    product: "Product",
    brand: "Brand",
    price: "Price",
    appPrice: "App price",
    amount: "Amount",
    unitPrice: "Unit price",
    deposit: "Deposit",
    from: "From",
    until: "Until",
    id: "Id",
  },
  de: {
    product: "Produkt",
    brand: "Marke",
    price: "Preis",
    appPrice: "App-Preis",
    amount: "Menge",
    unitPrice: "Grundpreis",
    deposit: "Pfand",
    from: "Ab",
    until: "Bis",
    id: "Id",
  },
};

export const REGULAR_HEADERS: Record<NoteLang, Record<RegularColumn, string>> = {
  en: {
    product: "Product",
    brand: "Brand",
    price: "Price",
    amount: "Amount",
    unitPrice: "Unit price",
    deposit: "Deposit",
    seen: "Seen",
    kind: "Kind",
    id: "Id",
    page: "Page",
  },
  de: {
    product: "Produkt",
    brand: "Marke",
    price: "Preis",
    amount: "Menge",
    unitPrice: "Grundpreis",
    deposit: "Pfand",
    seen: "Gesehen",
    kind: "Art",
    id: "Id",
    page: "Seite",
  },
};

export const offerColumnOf = headerLookup(OFFER_COLUMNS, OFFER_HEADERS);
export const regularColumnOf = headerLookup(REGULAR_COLUMNS, REGULAR_HEADERS);

/** The two section headings (written in the note language, both read, folded). */
export const SECTION_WORDS: Record<NoteLang, { offers: string; regular: string }> = {
  en: { offers: "Offers", regular: "Regular prices" },
  de: { offers: "Angebote", regular: "Regelpreise" },
};
export const OFFERS_HEADINGS = ["offers", "angebote"];
export const REGULAR_HEADINGS = ["regular prices", "regelpreise"];

/** The line under the title: the plugin owns the note and overwrites changes. */
export const BANNER: Record<NoteLang, (stores: string) => string> = {
  en: (stores) =>
    `> Written by Better Cooking with every "Fetch prices". Changes in this note are overwritten; correct a price in the ${stores} note.`,
  de: (stores) =>
    `> Von Better Cooking bei jedem "Preise holen" geschrieben. Änderungen in dieser Notiz werden überschrieben; einen Preis korrigierst du in der Notiz ${stores}.`,
};

export const TITLE: Record<NoteLang, (store: string) => string> = {
  en: (store) => `${store}: fetched prices`,
  de: (store) => `${store}: geholte Preise`,
};

/** The folder next to the Stores note that holds these notes (either language is read, the note language is written). */
export const FOLDER_NAMES: Record<NoteLang, string> = { en: "Prices", de: "Preise" };

export const MARKER = "fetched-prices";
export const KINDS = ["regular", "earlier"] as const;
export type RegularKind = (typeof KINDS)[number];
/** `unlisted`: the market is not in the chain's market list any more (nothing was fetched, nothing is wrong with the chain; "Find stores" fixes it). */
export const RESULTS = ["ok", "blocked", "changed", "offline", "error", "unlisted"] as const;
export type FetchResult = (typeof RESULTS)[number];

/** Limits: the whole note holds at most this many rows (food only, ADR 0012); texts are cut at these lengths. */
export const MAX_ROWS = 1500;
export const MAX_PRODUCT = 120;
export const MAX_BRAND = 40;
export const MAX_UNIT_PRICE = 40;
export const MAX_PAGE = 200;
export const MAX_SOURCES = 10;
export const MAX_MISSES = 500;
export const MAX_PRICE = 9999.99;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^\d{1,4}(\.\d{1,2})?$/;
const ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,31}$/;
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
/** A market id: a token, and for Globus `<code>/<slug>` ("rie/bochum"). */
const MARKET = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}(?:\/[a-z0-9][a-z0-9-]{0,59})?$/;
const FLYER_ID = /^[a-z0-9][a-z0-9-]{0,99}$/;
const PARSER = /^[a-z0-9][a-z0-9._-]{0,30}@\d{1,4}$/;
const SOURCE = /^https:\/\/[a-z0-9.-]{1,100}(\/[A-Za-z0-9\-._~%/?=&+,:@!$*;#]{0,150})?$/;
const PAGE = /^\/(?!\/)[A-Za-z0-9\-._~%/?=&+,:@!$*;]{0,198}$/;

/** An ISO day (YYYY-MM-DD) that exists; undefined for anything else (a day in another form is not read here). */
export const readDay = (s: string): string | undefined => (DAY.test(s) && parseDateInput(s) === s ? s : undefined);

/** A fetch time: a day, or a day with the time ("2026-12-01T18:04"); undefined for anything else. */
export function readStamp(s: string): string | undefined {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T([01]\d|2[0-3]):([0-5]\d))?$/.exec(s);
  return m && readDay(m[1]) ? s : undefined;
}

/** A price in EUR: plain digits with a point, above 0 and not above 9999.99; undefined for anything else (also "1,99", "€ 1.99"). */
export function readPrice(s: string): number | undefined {
  if (!MONEY.test(s)) return undefined;
  const n = Number(s);
  return n > 0 && n <= MAX_PRICE ? n : undefined;
}

/** A deposit: like a price, but 0 is allowed. */
export const readDeposit = (s: string): number | undefined => (/^0(\.0{1,2})?$/.test(s) ? 0 : readPrice(s));

/** EUR as the note writes it: two decimals, a point. */
export const writeMoney = (n: number): string => n.toFixed(2);

/** A text cell as one cut line (the escape at its start taken off); the cell as a whole is checked by the caller. */
export const readText = (cell: string, max: number): string => cutText(oneLine(readCell(cell)), max).trim();

/** The Amount cell: empty, or a pack or loose amount the planner reads ("500 g", "per kg"); undefined when it cannot be read. */
export function readAmountCell(cell: string): string | undefined {
  const t = oneLine(readCell(cell));
  return t === "" || (t.length <= 30 && parseAmount(t)) ? t : undefined;
}

export const readId = (s: string): string | undefined => (ID.test(s) ? s : undefined);
export const readKind = (s: string): RegularKind | undefined => KINDS.find((k) => k === s.trim().toLowerCase());
export const readResult = (s: string): FetchResult | undefined => RESULTS.find((r) => r === s);
export const readSlug = (s: string): string | undefined => (SLUG.test(s) ? s : undefined);
export const readToken = (s: string): string | undefined => (TOKEN.test(s) ? s : undefined);
export const readMarket = (s: string): string | undefined => (MARKET.test(s) ? s : undefined);
/** The id of a flyer (Lidl's slug, "aktionsprospekt-30-11-2026-05-12-2026-d41331"). */
export const readFlyerId = (s: string): string | undefined => (FLYER_ID.test(s) ? s : undefined);
/** "id@parser" of the last document read ("aktionsprospekt-30-11-2026-05-12-2026-d41331@lidl@1"). */
export const readTried = (s: string): string | undefined => {
  const at = s.indexOf("@");
  return at > 0 && readFlyerId(s.slice(0, at)) && readParser(s.slice(at + 1)) ? s : undefined;
};
export const readParser = (s: string): string | undefined => (PARSER.test(s) ? s : undefined);
export const readSource = (s: string): string | undefined => (s.length <= 200 && SOURCE.test(s) ? s : undefined);

/** The path of a product page on the chain's host ("/p/zwiebeln-2kg"); empty is no page; undefined for anything else (never a full address). */
export function readPage(s: string): string | undefined {
  return s === "" || (s.length <= MAX_PAGE && PAGE.test(s)) ? s : undefined;
}
