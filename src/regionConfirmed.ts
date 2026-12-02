// Markets whose region the plugin read from a chain's market list in this session (issue #238, #289): a market a user just added from a
// search, or one that a fetch checked against the list, has its region from the list, so no second download of the 4 MB list follows in that
// week, also when the fetch did not work out. A market that the list no longer has is remembered for the day. Kept in memory only, never written; valid for the
// Monday-to-Sunday week of the reading (a market moves to its next region at the week change). Pure. Tested in tests/regionConfirmed.test.ts.

import type { Market } from "./chains/types";
import { sameWeek } from "./fetchRegion";

const keyOf = (m: Market): string => [m.chain, m.id, m.region ?? "", m.nextRegion ?? ""].join("|");

export class RegionConfirmations {
  private seen = new Map<string, string>();
  private gone = new Map<string, string>();

  /** The market's region came from the chain's list on `day`. */
  mark(m: Market, day: string): void {
    if (!m.region) return;
    this.seen.set(keyOf(m), day);
    this.gone.delete(keyOf(m));
  }

  /** A run looked this market up in the chain's list on `day` and it was not there (closed, or the label was changed by hand). */
  markGone(m: Market, day: string): void {
    this.gone.set(keyOf(m), day);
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
}
