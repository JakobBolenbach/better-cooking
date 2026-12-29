// A stand-in for IntersectionObserver in the tests of src/nativeCover.ts.

/** The observers of the fake, one per covered layer; `show` reports how much of the layer is on screen. */
export const observers: FakeObserver[] = [];

export class FakeObserver {
  target: Element | undefined;
  constructor(private report: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe(el: Element) {
    this.target = el;
  }
  disconnect() {
    this.target = undefined;
  }
  show(ratio: number) {
    if (!this.target) return;
    const entry = { isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry;
    this.report([entry], this as unknown as IntersectionObserver);
  }
}
