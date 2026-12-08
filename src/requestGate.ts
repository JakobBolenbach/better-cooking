// The store search and the price fetch never run together (issue #238, ADR 0012 "Request limits", amended 04.12.2026 "chains side by side"): each builds
// its own guarded fetch per chain, and the gate lets only one of the two services be on; the other does nothing while it is held (the pages disable
// their buttons by the same state). What it does not do any more is serialise the requests: inside a price fetch the chains run side by side, and the
// lock and the pause per host (half a second in a fetch, one second in the store search) are the `HostPace` the gate carries. Both services give it
// to their guarded fetches, so a request still in flight and the pause hold across the hand-over (a run that ended, a cancel). In memory only. Pure.
// Tested in tests/requestGate.test.ts.

import { createHostPace, type HostPace } from "./hostPace";

export type GateHolder = "search" | "fetch";

/** What the pages see of the gate: who holds it and when that changes (the buttons and the hints follow it, issue #300). */
export type GateView = Pick<RequestGate, "held" | "subscribe">;

export class RequestGate {
  /** The clock per host for every guarded fetch of both services. */
  readonly pace: HostPace = createHostPace();
  private holder: GateHolder | null = null;

  private listeners = new Set<() => void>();

  /** `allowed`: asked before every request of both services (ADR 0020); unset: always. */
  constructor(allowed?: () => boolean) {
    if (allowed) this.pace.allowed = allowed;
  }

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
