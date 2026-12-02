// Markets whose region the plugin read from a chain's market list in this session (issue #238, #289): a market a user just added from a
// search has its region from the list, so the first fetch needs no second download of it. Kept in memory only, never written; valid for the
// Monday-to-Sunday week of the reading (a market moves to its next region at the week change). Pure. Tested in tests/regionConfirmed.test.ts.

import type { Market } from "./chains/types";
import { sameWeek } from "./fetchRegion";

const keyOf = (m: Market): string => [m.chain, m.id, m.region ?? "", m.nextRegion ?? ""].join("|");

export class RegionConfirmations {
  private seen = new Map<string, string>();

  /** The market's region came from the chain's list on `day`. */
  mark(m: Market, day: string): void {
    if (m.region) this.seen.set(keyOf(m), day);
  }

  /** Was this very market (id, region and next region) read from the list in the week of `today`? */
  has(m: Market, today: string): boolean {
    const day = this.seen.get(keyOf(m));
    return !!day && sameWeek(day, today);
  }
}
