// A small observable value (issue #601): state that lives above a page, so that it is still there when the page is shown again. Whoever writes to it (also a late
// answer after the page went) changes the one value and tells the subscribers; a page that is gone has none. No Obsidian, no Preact.
export class Store<S> {
  private value: S;
  private readonly listeners = new Set<() => void>();
  constructor(initial: S) {
    this.value = initial;
  }
  get(): S {
    return this.value;
  }
  /** Merges a part into the state and tells the subscribers. */
  patch(part: Partial<S>): void {
    this.value = { ...this.value, ...part };
    for (const l of [...this.listeners]) l();
  }
  /** Calls `l` after every change; returns the way to stop. */
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }
}
