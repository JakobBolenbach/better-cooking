// The listeners of the fetcher (issue #393): tells them after every change of the state, but a change of the counts alone (a request sent or done) at most
// every `drawMs` (about 4 times a second, with several chains side by side), so the bar is not drawn at every request. The latest state is always in the
// fetcher's `state()`; a call that was held back is made once the time is up, so the last count is never lost. Pure, no Obsidian. Tested in tests/fetchTell.test.ts.

export class Tell {
  private listeners = new Set<() => void>();
  private toldAt = -Infinity;
  private later: number | undefined;

  constructor(
    private drawMs = 250,
    private now: () => number = Date.now,
  ) {}

  /** Calls back after every change; returns the way to stop. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** Tells the listeners now, or (`counting`, and told less than `drawMs` ago) once the time is up. */
  tell(counting = false): void {
    const wait = this.toldAt + this.drawMs - this.now();
    if (counting && wait > 0) {
      this.later ??= window.setTimeout(() => this.tell(), wait);
      return;
    }
    if (this.later) window.clearTimeout(this.later);
    this.later = undefined;
    this.toldAt = this.now();
    for (const l of [...this.listeners]) l();
  }
}
