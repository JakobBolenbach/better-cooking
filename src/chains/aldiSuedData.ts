// What the Aldi Süd flyer site (prospekt.aldi-sued.de, a Publitas flyer) has in common for every file the chain reads, issue #238: the host,
// the flyer page (slug of the week, `cacheToken`, the days of validity), the list of page ranges from `spreads.json`, and the next week's
// slug. Only the structure is read; the page texts, images and every address in these files are dropped (llms.txt of the retailer: facts
// only). Pure, no Obsidian, no network. Tests: tests/chains/aldiSued.test.ts.

import { parseJson } from "../socialText";
import { asRecord, isoDay } from "./common";
import { addDays } from "./offerWeek";

export const HOST = "prospekt.aldi-sued.de";
export const ORIGIN = `https://${HOST}`;
/** The address that redirects to the current week's flyer (the plugin never computes the week). */
export const ROOT_URL = `${ORIGIN}/`;
/** The retailer's main site: only its products sitemap and the product pages of list items are asked (regular prices, aldiSuedRegular.ts). */
export const WWW_HOST = "www.aldi-sued.de";
export const WWW_ORIGIN = `https://${WWW_HOST}`;

/** More page ranges than this are not read (the real flyer has 18). */
export const MAX_RANGES = 60;

/**
 * A flyer slug that starts with week and year, as the retailer names it: "kw49-26-op-mp" (this week), "kw50-26-op" (next week),
 * "kw51-26-vop", "kw53-26-op-mp-regional". Only the guess of next week's slug needs this form.
 */
const WEEKLY = /^kw(\d{2})-(\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)$/;
/**
 * The flyer's own address in its page data: `"canonicalUrl":"https://prospekt.aldi-sued.de/kw49-26-op-mp/"`. Any slug of these characters
 * and this length is safe as a path segment and is read, whatever it is called.
 */
const CANONICAL = /"canonicalUrl":"https:\/\/prospekt\.aldi-sued\.de\/([a-z0-9-]{4,48})\/"/;
const TOKEN = /"cacheToken":"([A-Za-z0-9+/=_-]{8,200})"/;
/** The validity sentence of the page: "Aktuelle Angebote für: Montag 30.11.2026 I Donnerstag 03.12.2026 ...". */
const VALIDITY = /Aktuelle Angebote f(?:ü|ue|&uuml;|&#252;)r:([^"<]{0,300})/;
const DATE = /(\d{1,2})\.(\d{1,2})\.(\d{4})/g;

export interface FlyerPage {
  slug: string;
  /** The `version` parameter of the files of this flyer (a cache key); sent back as the page itself does. */
  token: string;
  /** The week of the offers: Monday and the Saturday of that week. */
  week: { from: string; until: string };
  /** Days of the validity sentence outside Monday to Saturday of that week (a holiday week with an extra day): a note, never a page change. */
  outside: string[];
}

/** The ISO days named in the validity sentence, in order. */
function validityDays(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(DATE)) {
    const day = isoDay(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
    if (day) out.push(day);
  }
  return out;
}

/** Monday and Saturday of the week that contains `day` (a Sunday belongs to the week after it: no flyer starts on the last day of one). */
function monToSat(day: string): { from: string; until: string } {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const from = weekday === 0 ? addDays(day, 1) : addDays(day, 1 - weekday);
  return { from, until: addDays(from, 5) };
}

/** The slug, token and week of a flyer page (the HTML), or null when one of them is missing (the page changed). */
export function parseFlyerPage(html: string): FlyerPage | null {
  const slug = CANONICAL.exec(html)?.[1];
  const token = TOKEN.exec(html)?.[1];
  const sentence = VALIDITY.exec(html)?.[1];
  if (!slug || !token || !sentence) return null;
  const days = validityDays(sentence).sort();
  if (!days.length) return null;
  // The week comes from the first day. A day outside Monday to Saturday of that week (Christmas Sunday, a Saturday after New Year in a
  // week 53 flyer) is only reported: the flyer is still the flyer, and a "changed" would pause the automatic fetch for a week.
  const week = monToSat(days[0]);
  const outside = days.filter((d) => d < week.from || d > week.until);
  return { slug, token, week, outside };
}

/** The page ranges of the flyer ("1", "2-3" ... "34") from `spreads.json`, or null when the file has not the shape. */
export function parseSpreadRanges(text: string): string[] | null {
  const spreads = parseJson(text);
  if (!Array.isArray(spreads)) return null;
  const out: string[] = [];
  for (const s of spreads.slice(0, MAX_RANGES)) {
    const pages = asRecord(s)?.pages;
    if (!Array.isArray(pages)) continue;
    const numbers = pages
      .map((p) => asRecord(p)?.number)
      .filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n < 1000);
    const range = numbers.join("-");
    if (numbers.length === pages.length && /^\d{1,3}(?:-\d{1,3})?$/.test(range) && !out.includes(range))
      out.push(range);
  }
  return out.length ? out : null;
}

/** The addresses of the files of a flyer: the page with its slug, `spreads.json` and the hotspot file of one page range. */
export const flyerUrl = (slug: string): string => `${ORIGIN}/${slug}/`;
export const spreadsUrl = (f: { slug: string; token: string }): string =>
  `${ORIGIN}/${f.slug}/spreads.json?version=${encodeURIComponent(f.token)}`;
export const hotspotsUrl = (f: { slug: string; token: string }, range: string): string =>
  `${ORIGIN}/${f.slug}/page/${range}/hotspots_data.json?version=${encodeURIComponent(f.token)}`;

/**
 * The slugs that may be next week's flyer, most likely first ("kw49-26-op-mp" gives "kw50-26-op"). A slug with a further suffix
 * ("-op-mp-regional") is asked for with that suffix first and then in the plain form; "-mp" belongs to the current week only. At the turn of
 * the year the number of weeks (52 or 53) is not known here, so both ways are listed. A slug that is not published answers 404 and the next
 * one is tried. A slug that does not start with week and year gives no candidate: no preview is asked for.
 */
export function nextSlugs(slug: string): string[] {
  const m = WEEKLY.exec(slug);
  if (!m) return [];
  const week = +m[1];
  const year = +m[2];
  const extra = m[3]
    .split("-")
    .slice(1)
    .filter((part) => part !== "mp");
  const kinds = extra.length ? [["op", ...extra].join("-"), "op"] : ["op"];
  const pad = (n: number): string => String(n).padStart(2, "0");
  const next = (w: number, y: number): string[] => kinds.map((kind) => `kw${pad(w)}-${pad(y % 100)}-${kind}`);
  if (week < 52) return next(week + 1, year);
  if (week === 52) return [...next(53, year), ...next(1, year + 1)];
  return next(1, year + 1);
}

/** How far outside its week a start day may lie (a preview day, the day after a Christmas Saturday) and still be read as that week's. */
const PLAUSIBLE_DAYS = 7;

/**
 * The ISO day of a flyer's "30.11." (start of an offer) inside the week of the flyer. No label, no date in it, or a date a few days outside
 * the week (a preview day, the day after a Christmas Saturday) gives the week's first day; a date more than a week away from the week is not
 * plausible and gives null: the row is left out.
 */
export function startDay(label: unknown, week: { from: string; until: string }): string | null {
  const m = typeof label === "string" ? /^\s*(\d{1,2})\.(\d{1,2})\.\s*$/.exec(label) : null;
  if (!m) return week.from;
  const monthDay = `${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const years = [week.from.slice(0, 4), week.until.slice(0, 4)];
  const days = years.map((y) => isoDay(`${y}-${monthDay}`)).filter((d): d is string => !!d);
  if (!days.length) return week.from;
  if (days.some((d) => d >= week.from && d <= week.until))
    return days.find((d) => d >= week.from && d <= week.until) ?? week.from;
  const near = days.some((d) => d >= addDays(week.from, -PLAUSIBLE_DAYS) && d <= addDays(week.until, PLAUSIBLE_DAYS));
  return near ? week.from : null;
}
