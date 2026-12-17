// The Overpass request of the Aldi Süd search, kept for the session (issue #674, ADR 0012 D5): the public server queues a request for 35 s and more, and a
// transfer that the user cancelled cannot be aborted (`requestUrl`), so it runs on. A new search at the same place and radius takes over that running
// request (while it is younger than the longest wait) or its answer (for ten minutes) instead of queueing again. In memory only, nothing on disk;
// only a finished answer is kept, a failure (a status other than 200, a query the server could not finish, a lost connection) is asked for again.
// Pure but for the injected transport and clock. Tests: tests/overpassShare.test.ts.

import { overpassFailure } from "./chains/aldiSuedStores";
import type { FetchResponse } from "./chains/types";
import { MAX_REQUEST_TIMEOUT_MS } from "./priceFetch";
import type { Transport } from "./priceTransport";

/** How long a finished answer is taken over, ms. */
export const OVERPASS_SHARE_MS = 10 * 60_000;
/** How long a request that is still running is taken over, ms: the longest a request is waited for (`MAX_REQUEST_TIMEOUT_MS`) and a small margin. */
export const OVERPASS_RUNNING_MS = MAX_REQUEST_TIMEOUT_MS + 5_000;

interface Entry {
  at: number;
  answer: Promise<FetchResponse>;
  done: boolean;
}

/**
 * The requests of this session by address (the address holds the rounded place and the radius: a search at another place or radius is another
 * request and waits for the running one at the host's lock, the plugin cannot abort a transfer). A take-over counts as a request in the run's
 * `stats()` (the safe side for the request limit).
 */
export class OverpassShare {
  private entries = new Map<string, Entry>();

  constructor(private now: () => number = () => Date.now()) {}

  private usable(e: Entry): boolean {
    return this.now() - e.at < (e.done ? OVERPASS_SHARE_MS : OVERPASS_RUNNING_MS);
  }

  /** Forgets everything (the price comparison is switched off, the plugin unloads). */
  clear(): void {
    this.entries.clear();
  }

  /** A transport that sends a request at most once per address and hands the same answer to every caller while the entry is usable. */
  wrap(inner: Transport): Transport {
    return (url) => {
      for (const [k, e] of this.entries) if (!this.usable(e)) this.entries.delete(k);
      const e = this.entries.get(url);
      if (e) return e.answer;
      const answer = inner(url);
      const mine: Entry = { at: this.now(), answer, done: false };
      this.entries.set(url, mine);
      const forget = (): void => {
        if (this.entries.get(url) === mine) this.entries.delete(url);
      };
      answer
        .then((r) => {
          if (r.status === 200 && !overpassFailure(r.text)) {
            mine.done = true;
            mine.at = this.now();
          } else forget();
        }, forget)
        .catch(forget);
      return answer;
    };
  }
}
