// What the "Fetch prices" bar says before and between runs (issue #238, ADR 0012 "When"): which stores can be fetched, for which of them
// there is no usable note yet, whether the offers are from a past week ("Offers of 30.11.-06.12. · new week since Monday"), and which
// stores a refusal has paused. Pure, no Obsidian. Tested in tests/fetchBar.test.ts.

import { currentCatalog } from "./fetchMerge";
import { largeStateOf } from "./fetchLarge";
import { newWeekSince, offersFresh, pausedUntil, targetOf } from "./fetchPlan";
import { locale, type Lang } from "./i18n";
import { isCatalogText, parseCatalog, type DayRange } from "./priceCatalog";
import { parseStoresNote } from "./storesNote";

export interface BarModel {
  /** Stores with a chain that a run can fetch (a market where one is needed). */
  fetchable: number;
  /** Stores with a `- Chain:` line, fetchable or not. */
  withChain: number;
  /** Fetchable stores that have no prices note (or one that is not ours). */
  missing: string[];
  /** Fetchable stores whose prices note is ours but damaged (a fetch rewrites it). The plan says the same for them. */
  damaged: string[];
  /** The offers of a fetchable store are from a past week: that week, and the first day after it. */
  stale?: { week: DayRange; since: string };
  /** Offers are not fresh but there is no week to name (a note with only an attempt). */
  staleNoWeek: boolean;
  /** The stores of chains with one big download (Lidl's flyer): fetched only by their own button (src/fetchLarge.ts), so they are not in `fetchable`. */
  large?: LargeModel;
  /** Stores a refusal or a changed page has paused (this market's note only), with the day until which nothing is tried automatically; the bar says so while the automatic fetch is on. */
  paused: { name: string; until: string }[];
  /** Fetchable stores whose market is not in the chain's list any more (the last attempt says `unlisted`): "Find stores" fixes it, a fetch cannot. */
  unlisted: string[];
}

export interface LargeModel {
  /** The stores' names, the approximate size for the line before the tap (MB; the question names the real one), the hosts. */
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
  /** The one store the button, the question and the run are about (its id): the first one that is due, else the first one to read again. */
  target?: string;
}

/** The bar's model for a Stores note and the texts of the prices notes (store id to text). */
export function barModel(
  storesText: string,
  catalogs: Record<string, string | undefined>,
  today: string,
  bodyToday = true,
): BarModel {
  const stores = parseStoresNote(storesText).stores.filter((s) => s.chain);
  const model: BarModel = {
    fetchable: 0,
    withChain: stores.length,
    missing: [],
    damaged: [],
    staleNoWeek: false,
    paused: [],
    unlisted: [],
  };
  let dueId: string | undefined;
  let againId: string | undefined;
  for (const s of stores) {
    const t = targetOf(s);
    if (t?.kind !== "ready") continue;
    const text = catalogs[s.id];
    if (t.chain.large) {
      const big = (model.large ??= {
        names: [],
        mb: t.chain.large.mb,
        hosts: [...t.chain.hosts],
        due: false,
        again: false,
        today: false,
      });
      big.names.push(s.name);
      const state = largeStateOf(text, t.chain, today, bodyToday);
      if (state === "due") {
        big.due = true;
        dueId ??= s.id;
      } else if (state === "again") {
        big.again = true;
        againId ??= s.id;
      } else if (state === "today") big.today = true;
      continue;
    }
    model.fetchable++;
    const read = text?.trim() ? parseCatalog(text) : undefined;
    if (!read?.ok) {
      (text && read && isCatalogText(text) ? model.damaged : model.missing).push(s.name);
      continue;
    }
    const header = read.catalog.header;
    // Not a stale or missing note, and only while it is the same market (a new search that chose another one clears it): the bar names the
    // store and points to "Find stores"; it is no reason for the red bar, and the automatic fetch is paused for it.
    if (header.attempt?.result === "unlisted" && (header.market ?? "") === (t.market?.id ?? "")) {
      model.unlisted.push(s.name);
      continue;
    }
    // The pause of the current market only (a note of another market is not this store's state).
    const until = pausedUntil(currentCatalog(text ?? "", t.chain, t.market)?.header, today);
    if (until) model.paused.push({ name: s.name, until });
    if (offersFresh(header, today)) continue;
    const since = newWeekSince(header, today);
    if (header.week && since) model.stale ??= { week: header.week, since };
    else if (!model.stale) model.staleNoWeek = true;
  }
  // One button at most: a flyer that is due is read for all the stores (the ones read already are skipped), so "read again" and the line wait for it.
  if (model.large?.due) model.large.again = model.large.today = false;
  else if (model.large?.again) model.large.today = false;
  // The one button, the question and the run refer to one store: the one that is due, else the one to read again.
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
