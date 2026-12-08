// The clock and the lock per host that every guarded fetch shares (issue #238, #387, ADR 0012 "Request limits" and its amendment "chains side by
// side"): when the last request to a host ended, and who may send the next one. A host gets at most one request in flight: `claim` is a queue per
// host (first come, first served) and a claim is held from the end of the wait for the host until the request has settled, whatever its result.
// The store search and the price fetch build a `PriceGet` per chain each, and the chains of one fetch run side by side; with one `HostPace` between
// all of them "no two requests to one host at once" and the pause per host hold across all of them, also right after a cancel (the request in
// flight cannot be aborted) and right after one run ended and the other began. Requests to different hosts overlap freely. In memory only. Pure.
// Tested in tests/hostPace.test.ts and tests/priceFetch.test.ts.

/** The pause per host in a price fetch run (ADR 0012, amended 04.12.2026 "chains side by side"): measured from the end of the last response of the host. */
export const FETCH_GAP_MS = 500;

/** The place of one caller in the queue of a host. */
export interface HostClaim {
  /** The host was free and is this caller's already (no waiting, not even a tick). */
  readonly immediate: boolean;
  /** Resolves when the host is this caller's. */
  readonly granted: Promise<void>;
  /** Gives the host to the next in the queue, or leaves the queue when the host was never granted. Safe to call twice. */
  readonly release: () => void;
}

export interface HostPace {
  /** When the last request to the host ended (the clock's time). */
  lastDone: Map<string, number>;
  /** Queues for the host; the claim is granted at once when nobody holds the host. */
  claim(host: string): HostClaim;
  /** Does somebody hold the host or wait for it? */
  busy(host: string): boolean;
  /** Asked before every request is sent; false ends that request as cancelled (the price comparison was switched off while a run was on, ADR 0020). Unset: always allowed. */
  allowed?: () => boolean;
}

interface Slot {
  grant: () => void;
  done: boolean;
}

export const createHostPace = (): HostPace => {
  const holders = new Map<string, Slot>();
  const waiting = new Map<string, Slot[]>();
  const pass = (host: string): void => {
    const next = waiting.get(host)?.shift();
    if (next) {
      holders.set(host, next);
      next.grant();
    } else {
      holders.delete(host);
      waiting.delete(host);
    }
  };
  return {
    lastDone: new Map(),
    busy: (host) => holders.has(host),
    claim: (host) => {
      let grant: () => void = () => undefined;
      const granted = new Promise<void>((resolve) => (grant = resolve));
      const slot: Slot = { grant, done: false };
      const immediate = !holders.has(host);
      if (!immediate) waiting.set(host, [...(waiting.get(host) ?? []), slot]);
      else {
        holders.set(host, slot);
        grant();
      }
      return {
        immediate,
        granted,
        release: () => {
          if (slot.done) return;
          slot.done = true;
          if (holders.get(host) === slot) pass(host);
          else
            waiting.set(
              host,
              (waiting.get(host) ?? []).filter((s) => s !== slot),
            );
        },
      };
    },
  };
};

/**
 * Keeps a host for the request `call` until it settled (whatever its result, also when the caller gave up on it by a cancel or a timeout), but not
 * longer than `staleMs`: then the next in the queue goes (a hung transport must not lock a host for the session). `onSettled` runs first, when the
 * transport ended. The claim is released at most once.
 */
export function holdUntilSettled(
  claim: HostClaim,
  call: Promise<unknown>,
  staleMs: number,
  clock: { after(ms: number, fn: () => void): () => void },
  onSettled: () => void,
): void {
  const stale = clock.after(staleMs, claim.release);
  void call
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() => {
      onSettled();
      stale();
      claim.release();
    });
}
