// One request at a time for the whole plugin (issue #238, ADR 0012 "Request limits"): the store search and the price fetch each build their own
// guarded fetch per chain, and the queue and the pause of one second per host hold only inside one of those. Two of them at once would send
// requests to the same host next to each other. The gate lets only one of the two services be on: the other does nothing while it is held
// (the pages disable their buttons by the same state). It also carries the `HostPace` that both services give their guarded fetches, so the
// pause per host and the request still in flight hold across the hand-over (a run that ended, a cancel). In memory only. Pure. Tested in tests/requestGate.test.ts.

import { createHostPace, type HostPace } from "./hostPace";

export type GateHolder = "search" | "fetch";

export class RequestGate {
  /** The clock per host for every guarded fetch of both services. */
  readonly pace: HostPace = createHostPace();
  private holder: GateHolder | null = null;
  private listeners = new Set<() => void>();

  /** The service that is on now, or null. */
  held(): GateHolder | null {
    return this.holder;
  }

  /** Takes the gate for `who`; gives the way to let go, or undefined when the other service holds it (or `who` does). */
  acquire(who: GateHolder): (() => void) | undefined {
    if (this.holder) return undefined;
    this.set(who);
    return () => {
      if (this.holder === who) this.set(null);
    };
  }

  /** Calls back when the gate is taken or let go; returns the way to stop. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private set(next: GateHolder | null): void {
    this.holder = next;
    for (const l of [...this.listeners]) l();
  }
}
