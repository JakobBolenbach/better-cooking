// The Overpass request of the Aldi Süd search, kept for the session (issue #674, ADR 0012 D5): the public server queues a request for 35 s and more, and a
// transfer that the user cancelled cannot be aborted (`requestUrl`), so it runs on. A new search at the same place and radius within ten minutes takes
// over that running request or its answer instead of queueing again. In memory only (like `RadiusCache`), nothing on disk; only a finished answer is
// kept, a failure (a status other than 200, a query the server could not finish, a lost connection) is asked for again.
// Pure but for the injected transport and clock. Tests: tests/overpassShare.test.ts.

import { overpassFailure } from "./chains/aldiSuedStores";
import type { FetchResponse } from "./chains/types";
import type { Transport } from "./priceTransport";

/** How long a running or finished request is taken over, ms. */
export const OVERPASS_SHARE_MS = 10 * 60_000;

/** The requests of this session by address (the address holds the rounded place and the radius). */
export class OverpassShare {
  private entries = new Map<string, { at: number; answer: Promise<FetchResponse> }>();

  constructor(private now: () => number = () => Date.now()) {}

  /** A transport that sends a request at most once per address within `OVERPASS_SHARE_MS` and hands the same answer to every caller. */
  wrap(inner: Transport): Transport {
    return (url) => {
      const e = this.entries.get(url);
      if (e && this.now() - e.at < OVERPASS_SHARE_MS) return e.answer;
      const answer = inner(url);
      const mine = { at: this.now(), answer };
      this.entries.set(url, mine);
      const forget = (): void => {
        if (this.entries.get(url) === mine) this.entries.delete(url);
      };
      answer.then((r) => (r.status === 200 && !overpassFailure(r.text) ? undefined : forget()), forget);
      return answer;
    };
  }
}
