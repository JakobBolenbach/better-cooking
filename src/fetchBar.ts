// What the "Fetch prices" bar says before and between runs (issue #238, ADR 0012 "When"): which stores can be fetched, for which of them
// there is no usable note yet, whether the offers are from a past week ("Offers of 30.11.-06.12. · new week since Monday"), and which
// stores a refusal has paused. Pure, no Obsidian. Tested in tests/fetchBar.test.ts.

import { currentCatalog } from "./fetchMerge";
import { freshWindow, newWeekSince, offersFresh, pausedUntil, targetOf } from "./fetchPlan";
import { locale, type Lang } from "./i18n";
import { isCatalogText, parseCatalog, type DayRange } from "./priceCatalog";
import type { CatalogHeader } from "./priceCatalogHeader";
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
  /** The stores' names, the size to name before the download (MB), the hosts, and whether a flyer is due (no fresh offers). */
  names: string[];
  mb: number;
  hosts: string[];
  due: boolean;
  /**
   * This week's flyer was read for one of the stores, on an earlier day than today (its offers are fresh, or the flyer that was read and not accepted
   * belongs to the current week): "read again" is offered, which downloads it anew. Not for the flyer of a past week (a new flyer is due then, and the
   * main button gets it), and not on the day it was read (a file that arrived is not loaded twice in a day).
   */
  again: boolean;
}

/** Was the flyer of the current week read for this note on an earlier day than today? Without the week of a read flyer there is no way to know, so no. */
function readEarlier(
  h: CatalogHeader,
  weekOf: ((id: string) => DayRange | undefined) | undefined,
  today: string,
): boolean {
  if (h.attempt?.day === today) return false;
  if (h.flyer && offersFresh(h, today)) return true;
  const slug = h.tried?.split("@")[0];
  const week = slug ? weekOf?.(slug) : undefined;
  if (!week) return false;
  const window = freshWindow({ ...h, week }, today);
  return window.from <= today && today <= window.until;
}

/** The bar's model for a Stores note and the texts of the prices notes (store id to text). */
export function barModel(storesText: string, catalogs: Record<string, string | undefined>, today: string): BarModel {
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
  for (const s of stores) {
    const t = targetOf(s);
    if (t?.kind !== "ready") continue;
    const text = catalogs[s.id];
    if (t.chain.large) {
      const head = text?.trim() ? parseCatalog(text) : undefined;
      const big = (model.large ??= {
        names: [],
        mb: t.chain.large.mb,
        hosts: [...t.chain.hosts],
        due: false,
        again: false,
      });
      big.names.push(s.name);
      if (!head?.ok || !offersFresh(head.catalog.header, today)) big.due = true;
      if (head?.ok && readEarlier(head.catalog.header, t.chain.large.weekOf, today)) big.again = true;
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
