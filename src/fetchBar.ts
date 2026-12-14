// What the "Fetch prices" bar says before and between runs (issue #238, ADR 0012 "When"): which chains can be fetched, for which of them
// there is no usable note yet, whether the offers are from a past week ("Offers of 30.11.-06.12. · new week since Monday"), and which
// stores a refusal has paused. Pure, no Obsidian. Tested in tests/fetchBar.test.ts.

import { chainTargets, isUsed, placeOfText } from "./chainUse";
import { chainOf } from "./chains";
import { planStops } from "./stopsPlan";
import { currentCatalog, headersOf } from "./fetchMerge";
import { largeStateOf } from "./fetchLarge";
import { newWeekSince, offersFresh, pausedUntil } from "./fetchPlan";
import { locale, type Lang } from "./i18n";
import { isCatalogText, parseCatalog, type DayRange } from "./priceCatalog";
import type { RegionsByChain, SearchState } from "./searchState";

export interface BarModel {
  /** Chains in use that a run can fetch (a market where one is needed). */
  fetchable: number;
  /** Chains in use, fetchable or not. */
  withChain: number;
  /** Fetchable chains that have no prices note (or one that is not ours). */
  missing: string[];
  /** Fetchable chains whose prices note is ours but damaged (a fetch rewrites it). The plan says the same for them. */
  damaged: string[];
  /** The offers of a fetchable chain are from a past week: that week, and the first day after it. */
  stale?: { week: DayRange; since: string };
  /** Offers are not fresh but there is no week to name (a note with only an attempt). */
  staleNoWeek: boolean;
  /** The chains with one big download (Lidl's flyer): fetched only by their own button (src/fetchLarge.ts), so they are not in `fetchable`. */
  large?: LargeModel;
  /** Chains a refusal or a changed page has paused, with the day until which nothing is tried automatically; the bar says so while the automatic fetch is on. */
  paused: { name: string; until: string }[];
  /** Chains in use whose markets are all out of the chain's list (the `unlisted` entries of the note, for 7 days): "Find stores" fixes it, a fetch cannot. */
  unlisted: string[];
  /** Built chains with a row on `auto` that is not in use because the Stores note has no place with coordinates to measure from, and no used stop: nothing is fetched or planned for them until the place is given (D4, D8). */
  idle: string[];
  /** The same, but the place is known and the chain's `auto` rows have no coordinates of their own, so no distance can be measured: the rows have to be added again with "Find stores". */
  idleRows: string[];
}

export interface LargeModel {
  /** The chain's name, the approximate size for the line before the tap (MB; the question names the real one), the hosts. */
  names: string[];
  mb: number;
  hosts: string[];
  /** A flyer is due: this week's was not read yet and the note holds no fresh offers. The main button is shown. */
  due: boolean;
  /**
   * This week's flyer was read (by the current parser) on an earlier day and no usable offers were taken from it: "read again" is offered, and the main
   * button is not (it would ask for 70 MB and download nothing). A flyer that was read and accepted ends the matter for the week (ADR 0012 D13), so it
   * gets no button, and neither does one that was read today.
   */
  again: boolean;
  /** This week's flyer was read today and gave nothing usable: no button, a line says a new try is possible tomorrow. */
  today: boolean;
  /** The one chain the button, the question and the run are about (its id): the one that is due, else the one to read again. */
  target?: string;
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
  closedToday = true,
  searches: Readonly<Record<string, SearchState | undefined>> = {},
  found: RegionsByChain = {},
  visited: Readonly<Record<string, string>> = {},
): BarModel {
  const targets = chainTargets(storesText, headersOf(catalogs), today, false, searches, found, visited);
  // What is due never depends on the stops the plan visits (a change of market keeps the rows, and the market only changes when the offers are due anyway; ADR 0012 D1, #628):
  // the bar reads the due state of a chain without a big download from the nearest-first market, so the banner still names the week of the offers it holds. A chain of one
  // big flyer per region reads the market a run asks, as its flyer is per region.
  const plain = visited
    ? new Map(chainTargets(storesText, headersOf(catalogs), today, false, searches, found).map((t) => [t.id, t]))
    : undefined;
  const idle = idleChains(storesText, new Set(targets.map((t) => t.id)));
  const model: BarModel = {
    fetchable: 0,
    withChain: targets.length,
    missing: [],
    damaged: [],
    staleNoWeek: false,
    paused: [],
    unlisted: [],
    idle: idle.place,
    idleRows: idle.rows,
  };
  let dueId: string | undefined;
  let againId: string | undefined;
  for (const t of targets) {
    if (t.status === "marketGone") {
      // Every market of the chain is out of its list: "Find stores" fixes it, a fetch cannot. No reason for the red bar.
      model.unlisted.push(t.name);
      continue;
    }
    if (t.status !== "ready" || !t.chain) continue;
    const text = catalogs[t.id];
    if (t.chain.large) {
      const big = (model.large ??= {
        names: [],
        mb: t.chain.large.mb,
        hosts: [...t.chain.hosts],
        due: false,
        again: false,
        today: false,
      });
      big.names.push(t.name);
      const state = largeStateOf(text, t.chain, today, closedToday, t.market);
      if (state === "due") {
        big.due = true;
        dueId ??= t.id;
      } else if (state === "again") {
        big.again = true;
        againId ??= t.id;
      } else if (state === "today") big.today = true;
      continue;
    }
    model.fetchable++;
    const read = text?.trim() ? parseCatalog(text) : undefined;
    if (!read?.ok) {
      (text && read && isCatalogText(text) ? model.damaged : model.missing).push(t.name);
      continue;
    }
    // The state of the current market only (a note of another market is not this chain's state), as `planStore` reads it.
    const here = currentCatalog(text ?? "", t.chain, (plain?.get(t.id) ?? t).market)?.header;
    const until = pausedUntil(here, today);
    if (until) model.paused.push({ name: t.name, until });
    // The bar mirrors what a tap would fetch (`planStore`): a chain without an offers page (`noOffers`, REWE) never plans offers, so no day of its note is "old offers"
    // (its day offers come from regular prices). Any other ready chain whose offers are not fresh has them due, also one that holds only a reference note.
    if (t.chain.noOffers === true || offersFresh(here, today)) continue;
    const since = newWeekSince(here, today);
    if (here?.week && since) model.stale ??= { week: here.week, since };
    else if (!model.stale) model.staleNoWeek = true;
  }
  // One button at most: "read again" and the line wait for a flyer that is due.
  if (model.large?.due) model.large.again = model.large.today = false;
  else if (model.large?.again) model.large.today = false;
  // The one button, the question and the run refer to one chain: the one that is due, else the one to read again.
  const target = model.large?.due ? dueId : model.large?.again ? againId : undefined;
  if (model.large && target) model.large.target = target;
  return model;
}

/** Is something missing or stale (the button is the main action)? */
export const needsFetch = (m: BarModel): boolean =>
  m.missing.length > 0 || m.damaged.length > 0 || !!m.stale || m.staleNoWeek;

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
