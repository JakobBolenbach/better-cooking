// The clock per host that every guarded fetch shares (issue #238, ADR 0012 "Request limits"): when the last request to a host ended and which
// request to it is still running. The store search and the price fetch build a `PriceGet` per chain each; with one `HostPace` between them
// the pause of one second per host and "no two requests to one host side by side" hold across both, also right after a cancel (the request
// in flight cannot be aborted) and right after one run ended and the other began. In memory only. Pure. Tested in tests/priceFetch.test.ts.

export interface HostPace {
  /** When the last request to the host ended (the clock's time). */
  lastDone: Map<string, number>;
  /** The request to the host that is still running (settled whatever its result). */
  running: Map<string, Promise<void>>;
}

export const createHostPace = (): HostPace => ({ lastDone: new Map(), running: new Map() });
