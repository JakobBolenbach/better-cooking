// What the gesture layers of the stores map (src/ui/storeMapGestures.ts) and of the card zoom (src/ui/useCardZoom.ts) share:
// points and distances, the position of a pointer inside an element, pointer capture that does not throw, and touch events
// kept from Obsidian mobile. No Obsidian; the math of each view stays in src/mapView.ts and src/cardZoom.ts.

export interface Point {
  x: number;
  y: number;
}

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** A position in the window, from the top left corner of `el`. */
export const localPoint = (el: Element, e: { clientX: number; clientY: number }): Point => {
  const r = el.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

/** Pointer capture can throw when the pointer is gone already; nothing to do then. */
export function capture(el: Element, id: number): void {
  try {
    el.setPointerCapture?.(id);
  } catch {
    /* the pointer is gone already */
  }
}
export function release(el: Element, id: number): void {
  try {
    if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id);
  } catch {
    /* nothing to release */
  }
}

/** A touch belongs to the element: Obsidian's swipes do not see it, and a move does not scroll or go back (iOS). */
export function takeTouch(e: Event): void {
  e.stopPropagation();
  if (e.type === "touchmove" && e.cancelable) e.preventDefault();
}
