// Zoom of the code or photo on the full screen of a card (#731): pinch, double tap and pan with pointer events, Ctrl and the
// mouse wheel, and the keys + - 0. The rules are in src/cardZoom.ts, src/ui/cardZoomer.ts measures and draws. Unzoomed it
// takes nothing from the page. A new `key` (other card, code or photo, turned photo) and a new size of the middle
// (rotation) reset it.
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  doubleTap,
  isDoubleTap,
  isTap,
  keyZoom,
  NO_ZOOM,
  panBy,
  pinch,
  wheelScale,
  zoomKeyAllowed,
  zoomTo,
  type Fingers,
  type Press,
  type ZoomState,
} from "../cardZoom";
import { capture, dist, mid, takeTouch, type Point } from "../gestures";
import { zoomer, type Zoomer } from "./cardZoomer";

/** The wheel rests: its next turn measures again. */
const WHEEL_REST_MS = 150;

const fingersOf = ([a, b]: Point[]): Fingers => ({ mid: mid(a, b), distance: dist(a, b) });

const pressOf = (zoom: Zoomer, e: PointerEvent): Press => ({ ...zoom.local(e), time: e.timeStamp });

/** Takes every finger that comes up: two taps at one spot zoom in there, or back out. */
function doubleTaps(zoom: Zoomer): (press: Press | null, e: PointerEvent) => void {
  let tapped: Press | null = null;
  return (press, e) => {
    const up = pressOf(zoom, e);
    const frame = e.type === "pointerup" && press && isTap(press, up) ? zoom.frame() : null;
    if (!frame) return void (tapped = null);
    if (!isDoubleTap(tapped, up)) return void (tapped = up);
    tapped = null;
    zoom.set(doubleTap(zoom.get(), frame, up));
  };
}

/** Pinch with two fingers, pan with one while zoomed, double tap. */
function pointers(middle: HTMLElement, zoom: Zoomer): () => void {
  const down = new Map<number, Point>();
  let start: { fingers: Fingers; z: ZoomState } | null = null;
  /** Between the fingers of the pinch: the point that stays when it ends. */
  let last: Point | null = null;
  let press: Press | null = null;
  const tap = doubleTaps(zoom);
  const restart = () => {
    start = down.size === 2 ? { fingers: fingersOf([...down.values()]), z: zoom.get() } : null;
  };
  /** The pinch is over: a barcode goes to the next scale with even bars. */
  const settle = () => {
    const frame = last && zoom.frame();
    if (frame && last) zoom.set(zoomTo(zoom.get(), frame, last, zoom.get().scale));
    last = null;
  };
  const onDown = (e: PointerEvent) => {
    // The first finger of a new gesture: one that was released outside the middle is forgotten.
    if (e.isPrimary) {
      down.clear();
      zoom.drop();
    }
    if (e.button > 0 || down.size >= 2 || !zoom.zoomable()) return;
    zoom.hold();
    down.set(e.pointerId, zoom.local(e));
    // A tap on the number selects it; the finger still counts for a pinch.
    const onNumber = !zoom.zoomed() && !!(e.target as Element).closest(".rz-kk-voll-nummer");
    press = down.size === 1 && !onNumber ? pressOf(zoom, e) : null;
    if (down.size === 2 || zoom.zoomed()) {
      e.preventDefault();
      for (const id of down.keys()) capture(middle, id);
    }
    restart();
  };
  const onMove = (e: PointerEvent) => {
    const from = down.get(e.pointerId);
    if (!from) return;
    const now = zoom.local(e);
    down.set(e.pointerId, now);
    if (!start && !zoom.zoomed()) return;
    const frame = zoom.frame();
    if (!frame) return;
    if (start) {
      const fingers = fingersOf([...down.values()]);
      last = fingers.mid;
      zoom.set(pinch(start.z, frame, start.fingers, fingers));
    } else zoom.set(panBy(zoom.get(), frame, now.x - from.x, now.y - from.y));
  };
  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return;
    settle();
    restart();
    tap(press, e);
    press = null;
    if (!down.size) zoom.drop();
  };
  const types = { pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onUp };
  for (const [type, fn] of Object.entries(types)) middle.addEventListener(type, fn as EventListener);
  return () => {
    for (const [type, fn] of Object.entries(types)) middle.removeEventListener(type, fn as EventListener);
  };
}

/** Wheel, keys, and the swipes of Obsidian mobile, which must not take a finger that zooms or moves the content. */
function inputs(root: HTMLElement, middle: HTMLElement, zoom: Zoomer): () => void {
  // What the wheel has asked for so far, and the zoom that came of it: a barcode takes steps, a trackpad sends less.
  let asked: { scale: number; z: ZoomState } | null = null;
  const win = middle.ownerDocument.defaultView ?? window;
  let rest = 0;
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey || !zoom.zoomable()) return;
    // Measured once for a run of wheel events: a trackpad sends one with every frame.
    zoom.hold();
    win.clearTimeout(rest);
    rest = win.setTimeout(zoom.drop, WHEEL_REST_MS);
    const frame = zoom.frame();
    if (!frame) return;
    e.preventDefault();
    const z = zoom.get();
    const scale = wheelScale(asked?.z === z ? asked.scale : z.scale, e.deltaY);
    zoom.set(zoomTo(z, frame, zoom.local(e), scale));
    asked = { scale, z: zoom.get() };
  };
  const key = (e: KeyboardEvent) => {
    const frame = zoomKeyAllowed(e) ? zoom.frame() : null;
    const next = frame && keyZoom(zoom.get(), frame, e.key);
    if (!next) return;
    e.preventDefault();
    zoom.set(next);
  };
  const touch = (e: TouchEvent) => {
    if (zoom.zoomed() || (e.touches.length >= 2 && zoom.zoomable())) takeTouch(e);
  };
  middle.addEventListener("wheel", wheel, { passive: false });
  middle.addEventListener("touchstart", touch, { passive: true });
  middle.addEventListener("touchmove", touch, { passive: false });
  root.addEventListener("keydown", key);
  return () => {
    win.clearTimeout(rest);
    middle.removeEventListener("wheel", wheel);
    middle.removeEventListener("touchstart", touch);
    middle.removeEventListener("touchmove", touch);
    root.removeEventListener("keydown", key);
  };
}

type Layer = RefObject<HTMLElement>;

/** Resets on a new size of the middle and keeps data-rollt true. The size counts the scroll bar: zooming hides it. */
function follow(middle: HTMLElement, zoom: Zoomer): () => void {
  const sizeOf = () => `${middle.offsetWidth}x${middle.offsetHeight}`;
  let size = sizeOf();
  zoom.overflow();
  if (typeof ResizeObserver === "undefined") return () => undefined;
  const watch = new ResizeObserver(() => {
    const now = sizeOf();
    if (now !== size) {
      zoom.drop();
      zoom.set(NO_ZOOM);
    }
    size = now;
    zoom.overflow();
  });
  watch.observe(middle);
  return () => watch.disconnect();
}

export function useCardZoom(root: Layer, middle: Layer, key: string) {
  const [zoomed, setZoomed] = useState(false);
  const current = useRef<Zoomer | null>(null);
  useEffect(() => {
    const full = root.current;
    const area = middle.current;
    if (!full || !area) return;
    const zoom = (current.current = zoomer(full, area, setZoomed));
    const off = [pointers(area, zoom), inputs(full, area, zoom), follow(area, zoom)];
    return () => {
      for (const stop of off) stop();
    };
  }, []);
  useLayoutEffect(() => {
    current.current?.drop();
    current.current?.set(NO_ZOOM);
  }, [key]);
  // The content changes its size without the middle doing so (a loaded photo, a measured code).
  useEffect(() => current.current?.overflow());
  return { zoomed, reset: () => current.current?.set(NO_ZOOM) };
}
