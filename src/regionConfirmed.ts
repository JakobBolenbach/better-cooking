// Markets whose region the plugin read from a chain's market list (issue #238, #289): a market a user just added from a search, or one that a
// fetch checked against the list, has its region from the list, so no second download of the 4 MB list follows in that week, also when the
// fetch did not work out. A market that the list no longer has is remembered for the day. Kept on this device (Obsidian's local storage, per
// vault, not synchronised, not in data.json) when a store is given, so a restart of the app does not read the list again; valid for the
// Monday-to-Sunday week of the reading (a market moves to its next region at the week change). Entries older than two weeks are dropped when
// it is saved. Tested in tests/regionConfirmed.test.ts.

import type { Market } from "./chains/types";
import { daysBetween } from "./fetchPlan";
import { sameWeek } from "./fetchRegion";
import type { LocalStore } from "./localStore";

const keyOf = (m: Market): string => [m.chain, m.id, m.region ?? "", m.nextRegion ?? ""].join("|");
const KEEP_DAYS = 14;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The pairs of a stored map; anything that is not a pair of strings with a date is left out. */
function pairs(value: unknown): [string, string][] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (p): p is [string, string] =>
      Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && typeof p[1] === "string" && DAY.test(p[1]),
  );
}

export class RegionConfirmations {
  private seen = new Map<string, string>();
  private gone = new Map<string, string>();

  constructor(private store?: LocalStore) {
    try {
      const v: unknown = store?.load();
      const o = v && typeof v === "object" ? (v as { seen?: unknown; gone?: unknown }) : {};
      this.seen = new Map(pairs(o.seen));
      this.gone = new Map(pairs(o.gone));
    } catch {
      /* nothing stored, or not readable: start empty */
    }
  }

  /** The market's region came from the chain's list on `day`. */
  mark(m: Market, day: string): void {
    if (!m.region) return;
    this.seen.set(keyOf(m), day);
    this.gone.delete(keyOf(m));
    this.save(day);
  }

  /** A run looked this market up in the chain's list on `day` and it was not there (closed, or the label was changed by hand). */
  markGone(m: Market, day: string): void {
    this.gone.set(keyOf(m), day);
    this.save(day);
  }

  /** Was this market found missing from the list today? Then the list is not read again for it today (a search that finds it clears this). */
  isGone(m: Market, today: string): boolean {
    return this.gone.get(keyOf(m)) === today;
  }

  /** Was this very market (id, region and next region) read from the list in the week of `today`? */
  has(m: Market, today: string): boolean {
    const day = this.seen.get(keyOf(m));
    return !!day && sameWeek(day, today);
  }

  private save(today: string): void {
    const fresh = (map: Map<string, string>): [string, string][] =>
      [...map].filter(([, day]) => daysBetween(day, today) <= KEEP_DAYS);
    try {
      this.store?.save({ seen: fresh(this.seen), gone: fresh(this.gone) });
    } catch {
      /* the device's storage is not writable: the memory still holds */
    }
  }
}
