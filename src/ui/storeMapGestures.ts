// Pan, pinch, wheel and keys of the stores map (issue #320). One effect puts native listeners on the map box:
// - pointer events with `setPointerCapture`, once a drag has moved more than a few pixels (a plain tap still reaches the pin under it);
// - two pointers pinch: the zoom follows the distance, the point between the fingers stays put, and on release the zoom snaps to a whole level;
// - the wheel zooms one level per notch around the cursor, with a non-passive listener so that the page does not scroll;
// - touch events stop at the box (`stopPropagation`) and `touchmove` is cancelled, so that Obsidian's sidebar swipe and the back swipe of iOS do
//   not start (the box also has `touch-action: none`, src/plugin.css);
// - positions come from `getBoundingClientRect()` of the box, not from `offsetX`.
// The pure math is in src/mapView.ts; this file only turns events into calls of it.
import type { RefObject } from "preact";
import { useEffect } from "preact/hooks";
import { panBy, pinchZoom, zoomAt, type MapView, type Point } from "../mapView";
import type { Size } from "../geo";

/** Pixels a pointer may move before a press counts as a drag (and not as a tap on a pin). */
export const DRAG_THRESHOLD = 4;
/** Wheel distance that makes one zoom step, and the pause after a step (trackpads send many small events). */
const WHEEL_STEP = 60;
const WHEEL_PAUSE_MS = 220;
/** Pixels an arrow key pans. */
const KEY_PAN = 60;

export interface GestureHost {
  box: RefObject<HTMLElement>;
  /** The current view and size (read when an event arrives). */
  get(): { view: MapView; size: Size } | null;
  set(view: MapView): void;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function useMapGestures(host: GestureHost): void {
  useEffect(() => {
    const el = host.box.current;
    if (!el) return;
    const pointers = new Map<number, Point>();
    let drag: { id: number; from: Point; view: MapView; moved: boolean } | null = null;
    let pinch: { d0: number; view: MapView; mid0: Point } | null = null;
    let wheelSum = 0;
    let wheelAt = 0;

    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const capture = (id: number) => {
      try {
        el.setPointerCapture(id);
      } catch {
        /* the pointer is gone already */
      }
    };
    const release = (id: number) => {
      try {
        if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
      } catch {
        /* nothing to release */
      }
    };
    const startDrag = (id: number, view: MapView) => {
      drag = { id, from: pointers.get(id)!, view, moved: false };
    };
    const startPinch = (view: MapView) => {
      const [a, b] = [...pointers.values()];
      for (const id of pointers.keys()) capture(id);
      drag = null;
      pinch = { d0: dist(a, b), view, mid0: mid(a, b) };
    };

    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest("[data-map-ui]")) return; // buttons and the attribution link keep their own clicks
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const s = host.get();
      if (!s) return;
      e.stopPropagation();
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) startDrag(e.pointerId, s.view);
      else if (pointers.size === 2) startPinch(s.view);
    };
    const move = (e: PointerEvent) => {
      const s = host.get();
      if (!s || !pointers.has(e.pointerId)) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const zoomed = zoomAt(pinch.view, s.size, pinch.mid0, pinchZoom(pinch.view.zoom, pinch.d0, dist(a, b)));
        const m = mid(a, b);
        host.set(panBy(zoomed, m.x - pinch.mid0.x, m.y - pinch.mid0.y));
      } else if (drag && drag.id === e.pointerId) {
        const dx = p.x - drag.from.x;
        const dy = p.y - drag.from.y;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
          drag.moved = true;
          capture(e.pointerId);
        }
        host.set(panBy(drag.view, dx, dy));
      }
    };
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      release(e.pointerId);
      const s = host.get();
      if (pinch && pointers.size < 2 && s) {
        const at = pointers.size === 1 ? [...pointers.values()][0] : pinch.mid0;
        const snapped = zoomAt(s.view, s.size, at, Math.round(s.view.zoom));
        host.set(snapped);
        pinch = null;
        const [rest] = pointers.keys();
        if (rest !== undefined) startDrag(rest, snapped);
      } else if (drag && drag.id === e.pointerId) drag = null;
    };
    const wheel = (e: WheelEvent) => {
      const s = host.get();
      if (!s) return;
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - wheelAt < WHEEL_PAUSE_MS) return;
      wheelSum += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (Math.abs(wheelSum) < WHEEL_STEP) return;
      const dir = wheelSum < 0 ? 1 : -1; // wheel up zooms in
      wheelSum = 0;
      wheelAt = now;
      host.set(zoomAt(s.view, s.size, local(e), Math.round(s.view.zoom) + dir));
    };
    const key = (e: KeyboardEvent) => {
      const s = host.get();
      if (!s || e.target !== el) return; // keys on a pin or a button are theirs
      const pan: Record<string, [number, number]> = {
        ArrowLeft: [KEY_PAN, 0],
        ArrowRight: [-KEY_PAN, 0],
        ArrowUp: [0, KEY_PAN],
        ArrowDown: [0, -KEY_PAN],
      };
      if (e.key in pan) host.set(panBy(s.view, ...pan[e.key]));
      else if (e.key === "+" || e.key === "=")
        host.set(zoomAt(s.view, s.size, { x: s.size.w / 2, y: s.size.h / 2 }, Math.round(s.view.zoom) + 1));
      else if (e.key === "-")
        host.set(zoomAt(s.view, s.size, { x: s.size.w / 2, y: s.size.h / 2 }, Math.round(s.view.zoom) - 1));
      else return;
      e.preventDefault();
    };
    const stop = (e: Event) => e.stopPropagation();
    const stopMove = (e: Event) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("keydown", key);
    el.addEventListener("touchstart", stop, { passive: true });
    el.addEventListener("touchmove", stopMove, { passive: false });
    el.addEventListener("touchend", stop, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("keydown", key);
      el.removeEventListener("touchstart", stop);
      el.removeEventListener("touchmove", stopMove);
      el.removeEventListener("touchend", stop);
    };
  }, [host]);
}
