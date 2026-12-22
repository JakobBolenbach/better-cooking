// The front matter of a chain's note after a run (issue #238, ADR 0012 "Storage", D1, D14): what the offers set anew, what stays from the old header,
// the attempt, the misses (30 days) and the unlisted markets (30 days; the choice of the market skips them for 7). Split out of src/fetchMerge.ts.
// Pure, no Obsidian, no network, no clock. Tested through tests/fetchMerge.test.ts.

import type { ChainOutcome, ChainStatus } from "./chains/types";
import { addDays } from "./dates";
import { daysBetween, LATER_DAYS, MISS_DAYS } from "./fetchPlan";
import type { ChainRun } from "./fetchMerge";
import { mergeRegions, withRegion } from "./chainRegions";
import { gaveRows } from "./fetchStatus";
import type { CatalogHeader, DayRange, OfferRow, PriceCatalog } from "./priceCatalog";
import { MAX_REGIONS, MAX_UNLISTED } from "./priceCatalogHeader";

const accepted = gaveRows;

/** An entry of the unlisted markets is forgotten after this many days (the choice of the market skips it for 7). */
const UNLISTED_KEEP_DAYS = 30;

/** The first and last day of the preview rows, at most 31 days wide (the note's limit); undefined without a preview. */
function previewWeek(rows: readonly OfferRow[], preview: ReadonlySet<string>, week: DayRange): DayRange | undefined {
  const own = rows.filter((r) => preview.has(r.id));
  if (!own.length) return undefined;
  const from = own.reduce((a, r) => (r.from < a ? r.from : a), own[0].from);
  const until = own.reduce((a, r) => (r.until > a ? r.until : a), own[0].until);
  const last = addDays(from, 30);
  return from > week.until ? { from, until: until > last ? last : until } : undefined;
}

/** The unlisted markets after the run (D14): the ones found gone today, the older ones still within 30 days, those found again dropped. */
function mergedUnlisted(prev: PriceCatalog | undefined, r: ChainRun): { id: string; day: string }[] {
  const gone = new Set(r.unlisted ?? []);
  const listed = new Set(r.listed ?? []);
  const keep = (prev?.header.unlisted ?? []).filter(
    (u) => !gone.has(u.id) && !listed.has(u.id) && daysBetween(u.day, r.today) <= UNLISTED_KEEP_DAYS,
  );
  return [...keep, ...[...gone].map((id) => ({ id, day: r.today }))].slice(-MAX_UNLISTED);
}

function mergedMisses(prev: PriceCatalog | undefined, r: ChainRun, today: string): CatalogHeader["misses"] {
  const asked = new Set(r.wanted.map((w) => w.key));
  const keep = (prev?.header.misses ?? []).filter((m) => !asked.has(m.key) && daysBetween(m.day, today) <= MISS_DAYS);
  const fresh = (accepted(r.regular) ? (r.regular.misses ?? []) : []).map((key) => ({ key, day: today }));
  // An item that showed an offer price or no price is a short miss: dated so that it ends after LATER_DAYS (see ChainOutcome.later).
  const soon = (accepted(r.regular) ? (r.regular.later ?? []) : []).map((key) => ({
    key,
    day: addDays(today, LATER_DAYS - MISS_DAYS),
  }));
  return [...keep, ...fresh, ...soon.filter((m) => !fresh.some((f) => f.key === m.key))];
}

/** What the header of the new note is built from: the rows and the week the offers give, and how the run went. */
export interface HeaderInput {
  rows: readonly OfferRow[];
  preview: ReadonlySet<string>;
  week: DayRange;
  /** The offers were cut: used, but not written as a fetch. */
  cut: boolean;
  /** The document is the one the note holds: its offers, preview and dropped count stay. */
  kept: boolean;
  status: ChainStatus;
  /** A chain without an offers page (REWE) wrote offers of the day: the note's week is that day (the writer keeps only offers inside the week). */
  dayWeek?: DayRange;
  /** The day the regular prices were refused or could not be read and are held back (ChainSource.regularApart). */
  hold?: string;
  /** The short cause of a failed attempt (`offline` or `error`), written as `error:`. */
  cause?: string;
}

/** A chain without an offers page (REWE) has read prices or misses of list items: that is its fetch (the note's `fetched`, which the plan and the candidate rules read). */
const readRegularOnly = (r: ChainRun): boolean =>
  r.chain.noOffers === true &&
  accepted(r.regular) &&
  (r.regular.products.length > 0 || (r.regular.misses?.length ?? 0) > 0);

/** The front matter of the note after a run: what the offers set anew, what stays from the old header, and the attempt. */
export function buildHeader(
  prev: PriceCatalog | undefined,
  r: ChainRun,
  run: ChainRun,
  offers: ChainOutcome | undefined,
  x: HeaderInput,
): CatalogHeader {
  const h = prev?.header ?? emptyHeader();
  const fresh = offers && !x.kept;
  const unlisted = mergedUnlisted(prev, r);
  // The regions a store search found stay under the ones the note holds and take only the places that are free, so a full note loses none of its own
  // entries to them; the market of the run is set over both.
  const held = h.regions ?? [];
  const known = (r.found ?? [])
    .filter((f) => !held.some((e) => e.id === f.id))
    .slice(0, Math.max(0, MAX_REGIONS - held.length));
  const base = known.length ? mergeRegions(held, known) : h.regions;
  const regions = r.market?.region
    ? withRegion(base, {
        id: r.market.id,
        region: r.market.region,
        ...(r.market.nextRegion ? { nextRegion: r.market.nextRegion } : {}),
      })
    : base;
  return {
    chain: r.chain.id,
    format: "chain",
    // A note that holds nothing from a fetch of the chain proper stays the reference note a reference run made; any other run removes the mark.
    ...(run.reference && (!prev || prev.header.reference) ? { reference: true as const } : {}),
    ...(r.market ? { market: r.market.id } : {}),
    ...(r.market?.region ? { region: r.market.region } : {}),
    ...(r.market?.nextRegion ? { nextRegion: r.market.nextRegion } : {}),
    ...((offers && !x.cut) || readRegularOnly(r)
      ? { fetched: r.stamp }
      : !offers && h.fetched
        ? { fetched: h.fetched }
        : {}),
    ...(offers ? { week: x.week } : x.dayWeek ? { week: x.dayWeek } : h.week ? { week: h.week } : {}),
    ...(fresh
      ? optionalRange("preview", previewWeek(x.rows, x.preview, x.week))
      : h.preview
        ? { preview: h.preview }
        : {}),
    ...(offers?.docId ? { flyer: offers.docId } : !offers && h.flyer ? { flyer: h.flyer } : {}),
    // A document that was downloaded and read is remembered also when the run failed or the rows were not accepted (the next tap does not load it again).
    ...(run.offers?.tried ? { tried: run.offers.tried } : h.tried ? { tried: h.tried } : {}),
    ...(fresh && offers.dropped !== undefined
      ? { dropped: Math.min(offers.dropped, 9999) }
      : h.dropped !== undefined && !fresh
        ? { dropped: h.dropped }
        : {}),
    attempt: { day: r.today, result: r.unlistedAll ? "unlisted" : x.status === "partial" ? "ok" : x.status },
    ...(x.cause ? { error: x.cause } : {}),
    ...(x.hold ? { regularHold: x.hold } : {}),
    ...(h.baseline !== undefined ? { baseline: h.baseline } : {}),
    sources: fresh ? offers.urls : h.sources,
    parser: r.chain.parser,
    misses: mergedMisses(prev, r, r.today),
    ...(unlisted.length ? { unlisted } : {}),
    ...(h.migratedLeft?.length ? { migratedLeft: h.migratedLeft } : {}),
    ...(regions?.length ? { regions } : {}),
  };
}

const emptyHeader = (): CatalogHeader => ({ chain: "", sources: [], misses: [] });
const optionalRange = (key: "preview", range: DayRange | undefined): { preview?: DayRange } =>
  range ? { [key]: range } : {};
