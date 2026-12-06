// What a fetch run makes of a store's prices note (issue #238, ADR 0012 "Storage", "When", "Errors"): the outcomes of the chain (offers and
// regular prices) and the note as it is now give the note to write. Offers are replaced as a whole when the fetch worked, regular rows are
// merged by Id (the newest Seen wins, earlier rows stay, 180 days without a refresh drop a row; a chain that gives its regular list as a
// whole, `ChainOutcome.complete`, replaces the regular rows, after the same count test as the offers: `wholeShrunk`), the struck-through "statt" price of an offer
// becomes a row of Kind `earlier`, misses are remembered for 30 days, and the attempt with its result is always recorded. A refusal, a
// changed page or an error in either part, and no connection as the whole result of the offers part, void the run: no rows of any part, only
// the attempt (the earlier rows stay, ADR "Errors"). A cut (`partial`) and no connection in the regular part after offers that gave rows (a
// gap, made by `runStore`) keep their rows. A result under 30 % of the last count is `changed`. A partial offers result (a cancel, a limit) without rows replaces
// nothing; with rows it replaces offers that are not fresh, but is not written as a fetch (no `fetched`), so the next tap reads the offers
// again. A market that is the same but has another region (Penny's selling region changes) keeps the regular and earlier rows and starts the
// offers anew. A price that is missing is never written as 0: a row without a plausible price is left out. Pure, no Obsidian, no network, no clock.
// Tested in tests/fetchMerge.test.ts.

import type { ChainOutcome, ChainSource, ChainStatus, FetchedProduct, Market, WantedItem } from "./chains/types";
import { daysBetween, defaultWeek, fetchedDay, offersFresh, PAUSE_DAYS, ROW_KEEP_DAYS } from "./fetchPlan";
import { addDays } from "./dates";
import { countCheck, gaveRows, usableBaseline, type RunEntry } from "./fetchStatus";
import { packAmount } from "./packText";
import {
  isCatalogText,
  newestById,
  parseCatalog,
  salvageRegular,
  type CatalogHeader,
  type DayRange,
  type FetchResult,
  type OfferRow,
  type PriceCatalog,
  type RegularRow,
} from "./priceCatalog";
import { readId, readPrice } from "./priceCatalogCells";
import { catalogId, formatCatalog } from "./priceCatalogWrite";
import { buildHeader } from "./fetchMergeHeader";
import { withoutOffers, type OfferLike } from "./fetchOfferCheck";

/** What the chain gave in a run (one representative market per chain); a part that was not due is absent. */
export interface ChainRun {
  chain: ChainSource;
  market: Market | null;
  /** The device's day and the time stamp written as the fetch time ("2026-12-02T14:05"). */
  today: string;
  stamp: string;
  offers?: ChainOutcome;
  /** A cancel, a limit, a timeout or a lost connection cut the reading of the offers (`partial` for another reason, a note on a page that was not read, is not a cut). */
  offersCut?: boolean;
  regular?: ChainOutcome;
  /** The run is the reference fetch (ADR 0012 D9): it marks a note it creates (`reference` in the header), and keeps the mark of a note that has it. */
  reference?: true;
  /** The items regular prices were asked for. */
  wanted: WantedItem[];
  /** Markets that turned out not to be in the chain's market list in this run (D14): they are recorded in the note's `unlisted` list with today's day. */
  unlisted?: string[];
  /** Markets of that list that the run found again (a forced run checks them): their entry leaves the list. */
  listed?: string[];
  /** Every market that qualifies is unlisted: nothing was fetched, only the attempt is recorded (result `unlisted`). */
  unlistedAll?: boolean;
}

export interface Merged {
  catalog: PriceCatalog;
  /** The user's line for this store. */
  entry: RunEntry;
  /** The result stored in the note (`partial` is stored as `ok`). */
  result: FetchResult;
}

const FAILING: ChainStatus[] = ["blocked", "changed", "error", "offline"];
const WORST: ChainStatus[] = ["blocked", "changed", "error", "offline", "partial", "ok"];

/** The status of a run with two parts: the worst of them (a refusal anywhere is `blocked`). */
export function combine(parts: (ChainStatus | undefined)[]): ChainStatus {
  const have = parts.filter((p): p is ChainStatus => !!p);
  return WORST.find((s) => have.includes(s)) ?? "ok";
}

const accepted = gaveRows;

/** Is there anything to write for the run: rows were read, pages are gone (their rows must drop), or the run failed (the attempt is recorded). A cancel or limit with no rows is not. */
export function worthWriting(r: Pick<ChainRun, "offers" | "regular" | "unlisted" | "listed" | "unlistedAll">): boolean {
  if (r.unlistedAll || r.unlisted?.length || r.listed?.length) return true;
  const parts = [r.offers, r.regular].filter((o): o is ChainOutcome => !!o);
  return parts.some(
    (o) =>
      !accepted(o) ||
      (o.counted ?? o.products.length) > 0 ||
      o.same === true ||
      (o.misses?.length ?? 0) > 0 ||
      (o.later?.length ?? 0) > 0 ||
      (o.gone?.length ?? 0) > 0,
  );
}

/** An Id for a row: the chain's id with a prefix so offers, regular and earlier rows never share one; a hash when it is not a valid Id. */
function rowId(prefix: string, id: string): string {
  const own = `${prefix}${id}`;
  return readId(own) ?? catalogId(prefix, id);
}

const plausible = (n: number | undefined): n is number => n !== undefined && readPrice(n.toFixed(2)) !== undefined;

function amountOf(p: FetchedProduct): string {
  return (
    packAmount(p.sizeText, { price: p.price ?? p.appPrice, unitPrice: p.unitPriceText, item: p.title }).amount ?? ""
  );
}

function offerRow(p: FetchedProduct, week: DayRange): OfferRow | undefined {
  const price = plausible(p.price) ? p.price : undefined;
  const appPrice = plausible(p.appPrice) ? p.appPrice : undefined;
  if (price === undefined && appPrice === undefined) return undefined;
  return {
    product: p.title,
    brand: p.brand ?? "",
    ...(price !== undefined ? { price } : {}),
    ...(appPrice !== undefined ? { appPrice } : {}),
    amount: amountOf(p),
    unitPrice: p.unitPriceText ?? "",
    ...(p.deposit !== undefined && p.deposit >= 0 ? { deposit: p.deposit } : {}),
    from: p.from ?? week.from,
    until: p.until ?? week.until,
    id: rowId("", p.id),
  };
}

/** The struck-through "statt" price of an offer as a row of Kind `earlier` (only when it is above the price the offer shows). */
function earlierRow(p: FetchedProduct, today: string): RegularRow | undefined {
  const now = p.price ?? p.appPrice;
  if (!plausible(p.earlier) || now === undefined || p.earlier <= now) return undefined;
  return {
    product: p.title,
    brand: p.brand ?? "",
    price: p.earlier,
    amount: amountOf(p),
    unitPrice: "",
    seen: today,
    kind: "earlier",
    id: rowId("e-", p.id),
    page: "",
  };
}

function regularRow(p: FetchedProduct, today: string): RegularRow | undefined {
  if (p.kind !== "regular" || !plausible(p.price)) return undefined;
  return {
    product: p.title,
    brand: p.brand ?? "",
    price: p.price,
    amount: amountOf(p),
    unitPrice: p.unitPriceText ?? "",
    ...(p.deposit !== undefined && p.deposit >= 0 ? { deposit: p.deposit } : {}),
    seen: today,
    kind: "regular",
    id: rowId("r-", p.id),
    page: p.page ?? "",
  };
}

/** The note as it is now: a readable one, the regular rows that survive in a damaged one of ours (offers are fetched anew), or nothing. */
export function previousCatalog(before: string): PriceCatalog | undefined {
  if (!before.trim()) return undefined;
  const read = parseCatalog(before);
  if (read.ok) return read.catalog;
  if (!isCatalogText(before)) return undefined;
  return { header: { chain: "", sources: [], misses: [] }, offers: [], regular: salvageRegular(before) };
}

/** The headers of the chains' notes by chain id (a note that cannot be read gives none): what `chainTargets` reads the markets and the unlisted markets from. */
export function headersOf(texts: Record<string, string | undefined>): Record<string, CatalogHeader | undefined> {
  return Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, previousCatalog(text ?? "")?.header]));
}

/**
 * The note as the run for this chain and market starts from it: the note of another chain is not kept, the run starts again. For another market
 * of the same chain, or the same market with another region (Penny moves a market to another selling region), the regular and earlier rows and
 * the misses stay (they are the only source of Penny's regular prices and grow across weeks; ADR 0012 D1), the offers and what belongs to them
 * are dropped; the list of unlisted markets and of left notes stays with the chain.
 */
export function currentCatalog(before: string, chain: ChainSource, market: Market | null): PriceCatalog | undefined {
  const old = previousCatalog(before);
  const h = old?.header;
  if (!old || !h?.chain) return old;
  if (h.chain !== chain.id) return undefined;
  // A chain with one big document (Lidl) has its offers by region: another stop of the same region keeps them (and the flyer id that goes with them).
  const sameMarket = chain.large !== undefined || (h.market ?? "") === (market?.id ?? "");
  if (sameMarket && (h.region ?? "") === (market?.region ?? "")) return old;
  const { chain: id, attempt, parser, misses, unlisted, migratedLeft, regions } = h;
  return {
    header: {
      chain: id,
      ...(h.format ? { format: h.format } : {}),
      ...(attempt ? { attempt } : {}),
      ...(h.regularHold ? { regularHold: h.regularHold } : {}),
      sources: [],
      misses,
      ...(parser ? { parser } : {}),
      ...(unlisted ? { unlisted } : {}),
      ...(migratedLeft ? { migratedLeft } : {}),
      ...(regions ? { regions } : {}),
    },
    offers: [],
    regular: old.regular,
  };
}

function newOffers(r: ChainRun, prev: PriceCatalog | undefined): ChainOutcome | "changed" | undefined {
  const o = r.offers;
  if (!accepted(o)) return undefined;
  // Rows that are all next week's never replace the offers of this week while those are fresh.
  if (o.previewOnly && prev && offersFresh(prev.header, r.today)) return undefined;
  // Neither does an older week's flyer (a CDN edge that still serves it): a result whose week ends before the week of a fresh note replaces nothing.
  const kept = prev?.header.week;
  if (o.week && kept && o.week.until < kept.from && prev && offersFresh(prev.header, r.today)) return undefined;
  const h = prev?.header;
  const last =
    h?.fetched && h.baseline ? { count: h.baseline, day: fetchedDay(h) ?? r.today, parser: h.parser } : undefined;
  const week = o.week ?? defaultWeek(r.today);
  const count = o.counted ?? o.products.filter((p) => offerRow(p, week)).length;
  // The document is the one the note holds (Lidl's unchanged flyer): nothing was read, the stored offers stay.
  if (o.same) return prev?.offers.length ? o : undefined;
  // A partial run without rows replaces nothing, and a cut one never replaces offers that are fresh.
  if (o.status === "partial" && (count === 0 || (r.offersCut && prev && offersFresh(prev.header, r.today))))
    return undefined;
  // A partial run (a limit, a cancel) has the rows it has: the share of the last count is only a test of a whole read.
  if (o.status === "ok" && countCheck(count, usableBaseline(last, r.today, r.chain.parser)) === "changed")
    return "changed";
  return o;
}

/**
 * A whole list (`complete`, Fristo's permanent prices) replaces the regular rows, so it has its own count test, also when the offers part did
 * not run (fresh offers): fewer rows than 30 % of the regular rows the note held (the page showed only a part of its list), or fewer than
 * MIN_ROWS without such a count, is `changed` and replaces nothing.
 */
function wholeShrunk(r: ChainRun, prev: PriceCatalog | undefined): boolean {
  const o = r.regular;
  if (!o || o.status !== "ok" || o.complete !== true) return false;
  const rows = (prev?.regular ?? []).filter((x) => x.kind === "regular");
  const day = rows.reduce((a, x) => (x.seen > a ? x.seen : a), "");
  const parser = prev?.header.parser;
  const own = rows.length && day ? { count: rows.length, day, parser } : undefined;
  // The rows' own day is old when only the offers part has read the page since; the header's count is renewed with every offers read.
  const h = prev?.header;
  const head = h?.fetched && h.baseline ? { count: h.baseline, day: fetchedDay(h) ?? r.today, parser } : undefined;
  const baseline = usableBaseline(own, r.today, r.chain.parser) ?? usableBaseline(head, r.today, r.chain.parser);
  return countCheck(o.counted ?? o.products.length, baseline) === "changed";
}

/** The regular rows of the note after the run: earlier ones, earlier prices of the new offers, rows of the regular run, 180 days at most. */
function mergedRegular(prev: PriceCatalog | undefined, r: ChainRun, offers: ChainOutcome | undefined): RegularRow[] {
  // Stored pages the chain reports gone (404, 410, delisted, no longer fitting): their rows go, except those of a page refreshed in this run.
  const gone = new Set(accepted(r.regular) ? (r.regular.gone ?? []) : []);
  const whole = accepted(r.regular) && r.regular.status === "ok" && r.regular.complete === true;
  // A whole list (Fristo's permanent prices) replaces the regular rows of the run's chain and market: what left the list leaves the note.
  const again = new Map((offers?.seenAgain ?? []).map((a) => [rowId("r-", a.id), a.price]));
  const rows: RegularRow[] = (prev?.regular ?? [])
    .filter((x) => (!x.page || !gone.has(x.page)) && !(whole && x.kind === "regular"))
    .map((x) => (again.get(x.id) === x.price ? { ...x, seen: r.today } : x)); // seen again by the offers read: the list's baseline stays fresh
  if (offers)
    for (const p of offers.products) rows.push(...[earlierRow(p, r.today)].filter((x): x is RegularRow => !!x));
  if (accepted(r.regular))
    for (const p of r.regular.products) rows.push(...[regularRow(p, r.today)].filter((x): x is RegularRow => !!x));
  return newestById(rows).filter((x) => daysBetween(x.seen, r.today) <= ROW_KEEP_DAYS);
}

const note = (o: ChainOutcome | undefined): string[] => (o?.note ? [o.note] : []);

/**
 * A chain whose regular prices come from another host than its offers (`ChainSource.regularApart`, Aldi Süd): a refusal, a changed page or an
 * error there voids only the regular part. The offers of the run stay, the regular part is dropped (and not counted as asked, so remembered
 * misses stay), and it is not asked for again for 7 days (`regularHold`, see src/fetchPlan.ts). The hold is renewed by a refusal, kept while it
 * lasts and cleared by a regular part that was read.
 */
function separated(before: string, run: ChainRun): { run: ChainRun; hold?: string; apartNote?: string } {
  if (run.chain.regularApart !== true) return { run };
  const prevHold = currentCatalog(before, run.chain, run.market)?.header.regularHold;
  const r = run.regular;
  if (r && ["blocked", "changed", "error"].includes(r.status))
    return {
      run: { ...run, regular: undefined, wanted: [] },
      hold: run.today,
      apartNote: `${run.chain.name}: the regular prices were refused or could not be read (${r.status}); the offers were kept and the regular prices are not asked for again for ${PAUSE_DAYS} days.`,
    };
  const held = prevHold && !r && addDays(prevHold, PAUSE_DAYS) > run.today ? prevHold : undefined;
  return { run, ...(held ? { hold: held } : {}) };
}

/**
 * A chain whose regular prices come from another host than its offers: a regular row that is a current offer of the chain at the same price is not kept
 * (src/fetchOfferCheck.ts). The offers are those this run read, or, when the offers part did not run (it runs about once a week), the fresh ones the note holds.
 */
function withoutCurrentOffers(run: ChainRun, prev: PriceCatalog | undefined): ChainRun {
  const regular = run.regular;
  if (run.chain.regularApart !== true || !regular || !accepted(regular) || !regular.products.length) return run;
  const current: OfferLike[] = run.offers
    ? accepted(run.offers)
      ? run.offers.products
      : []
    : prev && offersFresh(prev.header, run.today)
      ? prev.offers.map((o) => ({
          title: o.product,
          brand: o.brand,
          ...(o.price !== undefined ? { price: o.price } : {}),
        }))
      : [];
  return { ...run, regular: withoutOffers(regular, current) };
}

/**
 * The offer rows of a chain without an offers page (REWE, `noOffers`) after a run that read its regular prices: the prices below the regular one that the run saw
 * (`ChainOutcome.dayOffers`, valid on the fetch day only), and the offer rows of earlier runs that are still valid today. Undefined for any other chain or run.
 */
function dayOfferRows(r: ChainRun, prev: PriceCatalog | undefined): OfferRow[] | undefined {
  if (!r.chain.noOffers || !accepted(r.regular)) return undefined;
  const today = { from: r.today, until: r.today };
  const fresh = (r.regular.dayOffers ?? []).map((p) => offerRow(p, today)).filter((o): o is OfferRow => !!o);
  const ids = new Set(fresh.map((o) => o.id));
  return [...(prev?.offers ?? []).filter((o) => o.until >= r.today && !ids.has(o.id)), ...fresh];
}

/** The note to write for a run, built on `before` (the text in the note now, "" for none), and the line for the summary. */
export function mergeRun(before: string, input: ChainRun): Merged {
  const split = separated(before, input);
  const { hold, apartNote } = split;
  const prev = currentCatalog(before, split.run.chain, split.run.market);
  const run = withoutCurrentOffers(split.run, prev);
  const checked = newOffers(run, prev);
  const shrunk = wholeShrunk(run, prev);
  const status = combine([
    checked === "changed" ? "changed" : run.offers?.status,
    shrunk ? "changed" : run.regular?.status,
  ]);
  // A refusal, a changed page, no connection or an error anywhere in the run: no rows from any part of it.
  const failed = FAILING.includes(status);
  const r: ChainRun = failed ? { ...run, offers: undefined, regular: undefined, wanted: [] } : run;
  const offers = failed || checked === "changed" ? undefined : checked;
  // Offers that were cut are used but not written as a fetch (no `fetched`): the next tap reads them again.
  const cut = offers?.status === "partial" && run.offersCut === true;
  const week = offers?.week ?? defaultWeek(r.today);
  // An unchanged document: the stored offers stay, only the fetch time, the week and the document id are written anew.
  const kept = offers?.same === true;
  const rows = kept
    ? (prev?.offers ?? [])
    : offers
      ? offers.products.map((p) => offerRow(p, week)).filter((o): o is OfferRow => !!o)
      : [];
  const preview = new Set(offers ? offers.products.filter((p) => p.preview).map((p) => rowId("", p.id)) : []);
  const day = offers ? undefined : dayOfferRows(r, prev);
  const dayWeek = day?.length ? { from: r.today, until: r.today } : undefined;
  const header = buildHeader(prev, r, run, offers, {
    rows,
    preview,
    week,
    cut,
    kept,
    status,
    hold,
    ...(dayWeek ? { dayWeek } : {}),
  });
  const catalog: PriceCatalog = {
    header,
    offers: offers ? rows : (day ?? prev?.offers ?? []),
    regular: mergedRegular(prev, r, offers),
  };
  const written = counted(catalog);
  if (offers && offers.status === "ok") header.baseline = offers.counted ?? written.offers;
  const fetched =
    r.regular && accepted(r.regular) ? r.regular.products.filter((p) => regularRow(p, r.today)).length : 0;
  const notes = [
    ...note(run.offers),
    ...note(run.regular),
    ...(apartNote ? [apartNote] : []),
    ...(shrunk ? ["The list on the page is much shorter than before."] : []),
  ];
  const had = (prev?.offers.length ?? 0) + (prev?.regular.length ?? 0) > 0;
  return {
    catalog,
    result: header.attempt?.result ?? "ok",
    entry: {
      name: r.chain.name,
      outcome: { status, products: [], urls: [], ...(notes.length ? { note: notes.join(" ") } : {}) },
      offers: offers && !kept ? written.offers : 0,
      ...(offers && !kept && offers.dropped ? { dropped: offers.dropped } : {}),
      ...flyerEntry(run, status),
      ...(run.chain.id === "lidl" && run.offers && !/^\d{1,3}$/.test(run.market?.region ?? "")
        ? { national: true }
        : {}),
      regular: fetched,
      ...(had && prev?.header.fetched ? { keptDay: fetchedDay(prev.header) } : {}),
    },
  };
}

/** Why a big document gave no rows, for the line: the chain's own reason, or a flyer that was read and not accepted (`tried`, and the run is `changed`). */
const flyerEntry = (run: ChainRun, status: ChainStatus): Pick<RunEntry, "flyer"> => {
  const why = run.offers?.docState ?? (run.offers?.tried && status === "changed" ? "unusable" : undefined);
  return why ? { flyer: why } : {};
};

/** How many rows of a catalog the note really holds after the writer dropped what does not read back. */
function counted(c: PriceCatalog): { offers: number; regular: number } {
  const read = parseCatalog(formatCatalog(c, "Store", "en"));
  return read.ok
    ? { offers: read.catalog.offers.length, regular: read.catalog.regular.length }
    : { offers: 0, regular: 0 };
}
