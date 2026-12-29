// Zoom of the code or photo on the full screen of a card (#731): pinch, double tap and pan with pointer events, Ctrl and the
// mouse wheel, and the keys + - 0. The rules are in src/cardZoom.ts. It moves the element `.rz-kk-voll-zoom` inside
// `middle` with a 2D transform (an SVG stays sharp) and marks `middle` with data-gezoomt. Unzoomed it takes nothing from
// the page. A new `key` (other card, code or photo, turned photo) and a new size of the middle (rotation) reset it.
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
  wheelZoom,
  zoomKeyAllowed,
  type Fingers,
  type Point,
  type Press,
  type ZoomFrame,
  type ZoomState,
} from "../cardZoom";

interface Zoomer {
  zoomed: () => boolean;
  get: () => ZoomState;
  /** null without anything to zoom. */
  frame: () => ZoomFrame | null;
  set: (z: ZoomState) => void;
  /** A position in the window, from the top left corner of the middle. */
  local: (e: { clientX: number; clientY: number }) => Point;
}

function zoomer(root: HTMLElement, middle: HTMLElement, changed: (zoomed: boolean) => void): Zoomer {
  let z = NO_ZOOM;
  const target = () => middle.querySelector<HTMLElement | SVGElement>(".rz-kk-voll-zoom");
  return {
    zoomed: () => z.scale > 1,
    get: () => z,
    frame: () => {
      const el = target();
      if (!el) return null;
      const t = el.getBoundingClientRect();
      const m = middle.getBoundingClientRect();
      return {
        view: { width: m.width, height: m.height },
        content: {
          left: t.left - m.left - z.x,
          top: t.top - m.top - z.y,
          width: t.width / z.scale,
          height: t.height / z.scale,
        },
      };
    },
    set: (next) => {
      z = next;
      const el = target();
      const on = z.scale > 1;
      if (el) {
        el.style.transformOrigin = on ? "0 0" : "";
        el.style.transform = on ? `translate(${z.x}px, ${z.y}px) scale(${z.scale})` : "";
      }
      middle.toggleAttribute("data-gezoomt", on);
      // The reset button goes with the zoom: the focus must not fall to the body.
      if (!on && root.ownerDocument.activeElement?.classList.contains("rz-kk-voll-ganz"))
        root.querySelector<HTMLElement>(".rz-kk-voll-zu")?.focus({ preventScroll: true });
      changed(on);
    },
    local: (e) => {
      const m = middle.getBoundingClientRect();
      return { x: e.clientX - m.left, y: e.clientY - m.top };
    },
  };
}

const fingersOf = ([a, b]: Point[]): Fingers => ({
  mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  distance: Math.hypot(a.x - b.x, a.y - b.y),
});

/** Pinch with two fingers, pan with one while zoomed, double tap. */
function pointers(middle: HTMLElement, zoom: Zoomer): () => void {
  const down = new Map<number, Point>();
  let start: { fingers: Fingers; z: ZoomState } | null = null;
  let press: Press | null = null;
  let tapped: Press | null = null;
  const pressOf = (e: PointerEvent): Press => ({ ...zoom.local(e), time: e.timeStamp });
  const restart = () => {
    start = down.size === 2 ? { fingers: fingersOf([...down.values()]), z: zoom.get() } : null;
  };
  const onDown = (e: PointerEvent) => {
    // The number under the code stays selectable.
    const onNumber = !zoom.zoomed() && !!(e.target as Element).closest(".rz-kk-voll-nummer");
    if (e.button > 0 || down.size >= 2 || onNumber) return;
    down.set(e.pointerId, zoom.local(e));
    press = down.size === 1 ? pressOf(e) : null;
    if (down.size === 2 || zoom.zoomed()) {
      e.preventDefault();
      for (const id of down.keys()) middle.setPointerCapture?.(id);
    }
    restart();
  };
  const onMove = (e: PointerEvent) => {
    const last = down.get(e.pointerId);
    const frame = last && zoom.frame();
    if (!last || !frame) return;
    const now = zoom.local(e);
    down.set(e.pointerId, now);
    if (start) zoom.set(pinch(start.z, frame, start.fingers, fingersOf([...down.values()])));
    else if (zoom.zoomed()) zoom.set(panBy(zoom.get(), frame, now.x - last.x, now.y - last.y));
  };
  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return;
    restart();
    const up = pressOf(e);
    const tap = e.type === "pointerup" && !!press && isTap(press, up);
    press = null;
    const frame = tap ? zoom.frame() : null;
    if (!frame) return void (tapped = null);
    if (!isDoubleTap(tapped, up)) return void (tapped = up);
    tapped = null;
    zoom.set(doubleTap(zoom.get(), frame, up));
  };
  const types = { pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onUp };
  for (const [type, fn] of Object.entries(types)) middle.addEventListener(type, fn as EventListener);
  return () => {
    for (const [type, fn] of Object.entries(types)) middle.removeEventListener(type, fn as EventListener);
  };
}

/** Wheel, keys, and the swipes of Obsidian mobile, which must not take a finger that zooms or moves the content. */
function inputs(root: HTMLElement, middle: HTMLElement, zoom: Zoomer): () => void {
  const wheel = (e: WheelEvent) => {
    const frame = e.ctrlKey ? zoom.frame() : null;
    if (!frame) return;
    e.preventDefault();
    zoom.set(wheelZoom(zoom.get(), frame, zoom.local(e), e.deltaY));
  };
  const key = (e: KeyboardEvent) => {
    const frame = zoomKeyAllowed(e) ? zoom.frame() : null;
    const next = frame && keyZoom(zoom.get(), frame, e.key);
    if (!next) return;
    e.preventDefault();
    zoom.set(next);
  };
  const touch = (e: TouchEvent) => {
    if (!zoom.zoomed() && e.touches.length < 2) return;
    e.stopPropagation();
    if (e.type === "touchmove" && e.cancelable) e.preventDefault();
  };
  middle.addEventListener("wheel", wheel, { passive: false });
  middle.addEventListener("touchstart", touch, { passive: true });
  middle.addEventListener("touchmove", touch, { passive: false });
  root.addEventListener("keydown", key);
  return () => {
    middle.removeEventListener("wheel", wheel);
    middle.removeEventListener("touchstart", touch);
    middle.removeEventListener("touchmove", touch);
    root.removeEventListener("keydown", key);
  };
}

type Layer = RefObject<HTMLElement>;

export function useCardZoom(root: Layer, middle: Layer, key: string) {
  const [zoomed, setZoomed] = useState(false);
  const current = useRef<Zoomer | null>(null);
  useEffect(() => {
    const full = root.current;
    const area = middle.current;
    if (!full || !area) return;
    const zoom = (current.current = zoomer(full, area, setZoomed));
    const off = [pointers(area, zoom), inputs(full, area, zoom)];
    let size = `${area.clientWidth}x${area.clientHeight}`;
    const watch =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            const now = `${area.clientWidth}x${area.clientHeight}`;
            if (now !== size) zoom.set(NO_ZOOM);
            size = now;
          });
    watch?.observe(area);
    return () => {
      watch?.disconnect();
      for (const stop of off) stop();
    };
  }, []);
  useLayoutEffect(() => current.current?.set(NO_ZOOM), [key]);
  return { zoomed, reset: () => current.current?.set(NO_ZOOM) };
}
