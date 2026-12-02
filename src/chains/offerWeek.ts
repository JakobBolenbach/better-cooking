// What the chains with a weekly offer page share (issue #238, ADR 0012 "Offers are fresh"): days, the current offer week, next week's
// preview rows and the `changed` outcome. Pure, no Obsidian, no network. Tests: tests/chains/aldiNord.test.ts, tests/chains/offerWeek.test.ts.

import { isoDay } from "./common";
import type { ChainOutcome, FetchedProduct } from "./types";

const DAY_MS = 86_400_000;

/** The ISO day `n` days after `day`. */
export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** A run that ends without rows because the page no longer has the structure the parser knows. */
export const changed = (urls: string[], note: string): ChainOutcome => ({
  status: "changed",
  products: [],
  urls,
  note,
});

/**
 * The current offer week (ADR "Offers are fresh"): the span of the categories that contain `today` (the page's own days, about Monday to
 * Saturday), else Monday to Sunday around `today`. The days of single promotions are not used: some run Thursday to Wednesday into the
 * next week and would make an old fetch look fresh until then.
 */
export function offerWeek(
  ranges: { from: string; until: string }[],
  today: string,
): { from: string; until: string } | undefined {
  const day = isoDay(today);
  if (!day) return undefined;
  const now = ranges.filter((r) => r.from <= day && day <= r.until);
  if (now.length)
    return {
      from: now.reduce((a, r) => (r.from < a ? r.from : a), now[0].from),
      until: now.reduce((a, r) => (r.until > a ? r.until : a), now[0].until),
    };
  const sinceMonday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = addDays(day, -sinceMonday);
  return { from, until: addDays(from, 6) };
}

/**
 * The span of a page's single promotions as one offer-week range: from the first start to the last end, at most a week long (from + 6
 * days). A promotion that runs into the next week (Monday to Tuesday after) must not stretch the week and make old data look fresh.
 */
export function spanRange(from: string | undefined, until: string | undefined): { from: string; until: string }[] {
  if (!from || !until || until < from) return [];
  const last = addDays(from, 6);
  return [{ from, until: until > last ? last : until }];
}

/**
 * The preview rows that are next week's: they start after `until` of this week. A product on offer in both weeks has the same id; its
 * preview row takes the id with its first day (`-<from>`), and a row whose id is still taken is dropped. `taken` is updated.
 */
export function previewRows(rows: FetchedProduct[], taken: Set<string>, until: string | undefined): FetchedProduct[] {
  const out: FetchedProduct[] = [];
  for (const r of rows) {
    if (!r.from || (until && r.from <= until)) continue;
    const id = taken.has(r.id) ? `${r.id}-${r.from}` : r.id;
    if (taken.has(id)) continue;
    taken.add(id);
    out.push(id === r.id ? r : { ...r, id });
  }
  return out;
}
