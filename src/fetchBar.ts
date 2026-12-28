// What the "Fetch prices" bar says before and between runs (issue #238, ADR 0012 "When", #704): which chains can be fetched and, by name, what is
// the matter with each: no prices yet, a damaged note, offers of last week or an older one, offers that start on a coming day, and which
// chains a refusal or a changed page has paused. Pure, no Obsidian. Tested in tests/fetchBar.test.ts.

import { chainTargets, isUsed, placeOfText, type ChainTarget } from "./chainUse";
import { chainOf } from "./chains";
import { planStops } from "./stopsPlan";
import { currentCatalog, headersOf } from "./fetchMerge";
import { addDays } from "./dates";
import {
  daysBetween,
  defaultWeek,
  fetchedDay,
  freshWindow,
  newWeekSince,
  offersDue,
  offersFresh,
  pausedUntil,
  pendingFrom,
} from "./fetchPlan";
import { locale, type Lang } from "./i18n";
import { isCatalogText, parseCatalog, type CatalogHeader, type PriceCatalog } from "./priceCatalog";
import type { RegionsByChain, SearchState } from "./searchState";
import { ownValue } from "./ownKeys";
import { offersOver, offersUsed, priceUsable } from "./shopPrices";
import type { ChainSource } from "./chains/types";

export interface BarModel {
  /** Chains in use that a run can fetch (a market where one is needed). */
  fetchable: number;
  /** Chains in use, fetchable or not. */
  withChain: number;
  /** Fetchable chains that have no prices note (or one that is not ours). */
  missing: string[];
  /** Fetchable chains whose prices note is ours but damaged (a fetch rewrites it). The plan says the same for them. */
  damaged: string[];
  /** Chains whose offers ended within the last week. */
  lastWeek: string[];
  /** Chains whose offers ended longer ago, with the last day they held. */
  old: { name: string; until: string }[];
  /** Chains whose note holds only offers that start on a coming day: nothing newer can come before, so nothing is missing. `far`: more than 6 days away. */
  pending: { name: string; from: string; far?: true }[];
  /** Chains whose week has begun while the note still holds what was read ahead of it (a preview); the offers hold. */
  early: string[];
  /** Chains whose note holds prices or an attempt, and no offers of any week. */
  noOffers: string[];
  /** Chains a refusal or a changed page has paused, with the day until which nothing is tried automatically. They are in no other list: a tap does not mend them. */
  paused: Paused[];
  /** Chains with no offer left that a fetch cannot be expected to mend today (the week's offers ran out early, or the Sunday after it): the last day and the day new ones come. */
  ended: { name: string; until: string; next: string }[];
  /** Chains in use whose markets are all out of the chain's list (the `unlisted` entries of the note, for 7 days): "Find stores" fixes it, a fetch cannot. */
  unlisted: string[];
  /** Built chains with a row on `auto` that is not in use because the Stores note has no place with coordinates to measure from, and no used stop: nothing is fetched or planned for them until the place is given (D4, D8). */
  idle: string[];
  /** The same, but the place is known and the chain's `auto` rows have no coordinates of their own, so no distance can be measured: the rows have to be added again with "Find stores". */
  idleRows: string[];
}

export interface Paused {
  name: string;
  until: string;
  result: "blocked" | "changed";
  /** The fetched prices the plan uses today for the chain: offers that still hold, only regular prices, or none. */
  prices: "offers" | "regular" | "none";
  /** The automatic fetch of this device leaves the chain out, so no automatic try is promised. */
  byHand?: true;
  /** The button whose tap reads something for the chain: "Fetch prices" (its offers are due) or "Fetch again"; unset when neither does. */
  tap?: "fetch" | "again";
}

/** Which of a note's prices count today, offers as the plan reads them (`offersUsed`). */
function pricesInUse(catalog: PriceCatalog, today: string, appPrices: boolean): Paused["prices"] {
  if (offersUsed(catalog.offers, today, appPrices)) return "offers";
  return catalog.regular.length ? "regular" : "none";
}

/**
 * Would no tap read the chain's document: this parser read it and did not take it, or took it and its week still runs. Neither button
 * downloads such a flyer again (ADR 0012, "Erneut holen does not read a flyer again").
 */
function readAlready(header: CatalogHeader, parser: string, today: string): boolean {
  if (!header.tried?.endsWith(`@${parser}`)) return false;
  if (header.tried !== `${header.flyer}@${parser}`) return true;
  return !!header.week && priceUsable(header.week, today);
}

function pausedTap(chain: ChainSource, header: CatalogHeader | undefined, today: string): Paused["tap"] {
  if (header && readAlready(header, chain.parser, today)) return undefined;
  return !chain.noOffers && offersDue(header, today) ? "fetch" : "again";
}

/** The Sunday right after a week that ended before it: new offers come on Monday, so there is nothing to call out of date yet. */
const sundayAfter = (week: CatalogHeader["week"], today: string): boolean =>
  !!week && today > week.until && today === defaultWeek(week.until).until;

/** The offers of the week in the note are over: when the last one held, and when the next can come (a coming offer, else the Monday after). */
function overInWeek(
  header: CatalogHeader | undefined,
  catalog: PriceCatalog,
  at: { today: string; appPrices: boolean },
) {
  const { today, appPrices } = at;
  if (!offersOver(catalog.offers, today, appPrices)) return undefined;
  const until = catalog.offers.reduce((a, o) => (o.until && o.until < today && o.until > a ? o.until : a), "");
  const next = catalog.offers.reduce(
    (a, o) => (o.from && o.from > today && o.from < a ? o.from : a),
    addDays(defaultWeek(freshWindow(header, today).until).until, 1),
  );
  return { until, next };
}

/** Sorts a fetchable chain with a readable note into the model. `here` is the state of the market a run asks, `held` that of the note's market. */
function sortChain(
  model: BarModel,
  chain: { name: string; noOffers: boolean; source: ChainSource; byHand: boolean },
  state: { here: CatalogHeader | undefined; held: CatalogHeader | undefined; catalog: PriceCatalog },
  at: { today: string; appPrices: boolean },
): void {
  const { here, held, catalog } = state;
  const { today, appPrices } = at;
  const { name } = chain;
  const rows = catalog.offers.length + catalog.regular.length;
  const since = chain.noOffers ? undefined : newWeekSince(held, today);
  const until = pausedUntil(here, today, chain.source);
  if (until) {
    // A paused chain says its own line and nothing else: no tap mends it, so it is no reason for the red box, whatever its note holds (#704).
    const result = here?.attempt?.result === "blocked" ? "blocked" : "changed";
    const prices = pricesInUse(catalog, today, appPrices);
    const tap = pausedTap(chain.source, here, today);
    const byHand = chain.byHand ? { byHand: true as const } : {};
    model.paused.push({ name, until, result, prices, ...byHand, ...(tap ? { tap } : {}) });
    return;
  }
  // The bar mirrors what a tap would fetch (`planStore`): a chain without an offers page (`noOffers`, REWE) never plans offers, so no day of its note is "old offers"
  // (its day offers come from regular prices). Any other ready chain whose offers are not fresh has them due, also one that holds only a reference note.
  if (chain.noOffers) return;
  if (offersFresh(here, today) || sundayAfter(here?.week, today)) {
    // The plan has no offer of the chain any more, and none is expected before the week changes: said quietly.
    const over = overInWeek(here, catalog, at);
    if (over) model.ended.push({ name, ...over });
    return;
  }
  const from = pendingFrom(here, today);
  if (from) model.pending.push({ name, from, ...(daysBetween(today, from) > 6 ? { far: true as const } : {}) });
  else if (held?.week && since) {
    if (daysBetween(since, today) < 7) model.lastWeek.push(name);
    else model.old.push({ name, until: held.week.until });
  } else if (held?.week && held.week.from <= today && fetchedDay(held)) {
    // The offers hold today.
    if ((fetchedDay(held) ?? "") < held.week.from) model.early.push(name);
    else model.noOffers.push(name);
  } else if (rows === 0 && !fetchedDay(held)) model.missing.push(name);
  else model.noOffers.push(name);
}

/**
 * The built chains that have a row on `auto` which is not in use and no stop that is, and why: no place with coordinates (`place`), or the place is
 * there and the row has no coordinates (`rows`). An `auto` row with coordinates outside the radius is working as intended and is not named.
 */
function idleChains(storesText: string, inUse: ReadonlySet<string>): { place: string[]; rows: string[] } {
  const place = placeOfText(storesText);
  const names = { place: new Map<string, string>(), rows: new Map<string, string>() };
  for (const { stop } of planStops(storesText).stops) {
    const chain = chainOf(stop.chainId ?? "") ?? chainOf(stop.chain);
    if (!chain || inUse.has(chain.id) || stop.use !== "auto" || isUsed(stop, place)) continue;
    const noCoords = stop.lat === undefined || stop.lng === undefined;
    if (!place.coords) names.place.set(chain.id, chain.name);
    else if (noCoords) names.rows.set(chain.id, chain.name);
  }
  for (const id of names.place.keys()) names.rows.delete(id);
  return { place: [...names.place.values()], rows: [...names.rows.values()] };
}

/** The bar's model for a Stores note and the texts of the chains' prices notes (chain id to text). */
export function barModel(
  storesText: string,
  catalogs: Record<string, string | undefined>,
  today: string,
  searches: Readonly<Record<string, SearchState | undefined>> = {},
  found: RegionsByChain = {},
  visited: Readonly<Record<string, string>> = {},
  device: { appPrices?: boolean; leftOut?: (t: ChainTarget) => boolean } = {},
): BarModel {
  const { appPrices = true, leftOut } = device;
  const targets = chainTargets(storesText, headersOf(catalogs), today, false, searches, found, visited);
  const idle = idleChains(storesText, new Set(targets.map((t) => t.id)));
  const model: BarModel = {
    fetchable: 0,
    withChain: targets.length,
    missing: [],
    damaged: [],
    lastWeek: [],
    old: [],
    pending: [],
    early: [],
    noOffers: [],
    paused: [],
    ended: [],
    unlisted: [],
    idle: idle.place,
    idleRows: idle.rows,
  };
  for (const t of targets) {
    if (t.status === "marketGone") {
      // Every market of the chain is out of its list: "Find stores" fixes it, a fetch cannot. No reason for the red bar.
      model.unlisted.push(t.name);
      continue;
    }
    if (t.status !== "ready" || !t.chain) continue;
    const text = ownValue(catalogs, t.id);
    model.fetchable++;
    const read = text?.trim() ? parseCatalog(text) : undefined;
    if (!read?.ok) {
      (text && read && isCatalogText(text) ? model.damaged : model.missing).push(t.name);
      continue;
    }
    // The state of the current market only (a note of another market is not this chain's state), as `planStore` reads it.
    const here = currentCatalog(text ?? "", t.chain, t.market)?.header;
    // The offers the note holds are those of the market in its header, also when the run asks another one (the visited stop) at this refresh.
    const held = currentCatalog(
      text ?? "",
      t.chain,
      t.candidates.find((c) => c.id === read.catalog.header.market) ?? t.market,
    )?.header;
    sortChain(
      model,
      { name: t.name, noOffers: t.chain.noOffers === true, source: t.chain, byHand: leftOut?.(t) === true },
      { here, held, catalog: read.catalog },
      { today, appPrices },
    );
  }
  return model;
}

/** Is something missing or stale (the button is the main action)? */
export const needsFetch = (m: BarModel): boolean =>
  [m.missing, m.damaged, m.lastWeek, m.old, m.noOffers].some((chains) => chains.length > 0);

/** A day as the bar writes it: "30.11." / "30 Nov". */
export function shortDay(iso: string, lang: Lang): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  if (lang === "de") return `${m[2]}.${m[1]}.`;
  return new Date(Date.UTC(2000, +m[1] - 1, +m[2])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** The weekday of a day as a word ("Monday"), in the language. */
export const weekdayOf = (iso: string, lang: Lang): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale(lang), { weekday: "long", timeZone: "UTC" });
