// Zoom and pan of the code or picture on the full screen of a card (#731): scale 1 to 4, a pinch and a double tap keep the
// point under the finger, and the content cannot be moved off screen. No DOM; src/ui/useCardZoom.ts listens and draws.
// Tested in tests/cardZoom.test.ts.
import type { Box } from "./cardSize";

export interface Point {
  x: number;
  y: number;
}
/** The content is drawn moved by x, y (px) and scaled from its top left corner. */
export interface ZoomState extends Point {
  scale: number;
}
export interface ZoomFrame {
  /** The area the content may be shown in. */
  view: Box;
  /** The unzoomed content, from the top left corner of the view. */
  content: Box & { left: number; top: number };
}
export interface Fingers {
  mid: Point;
  distance: number;
}
export interface Press extends Point {
  /** ms */
  time: number;
}

export const NO_ZOOM: ZoomState = { scale: 1, x: 0, y: 0 };
const MAX_SCALE = 4;
/** Below this the content is unzoomed: rounding must not leave a zoom nobody sees. */
const MIN_ZOOMED = 1.01;
const DOUBLE_TAP_SCALE = 2.5;
const KEY_STEP = 1.5;
const WHEEL_RATE = 0.004;
const TAP_PX = 10;
const TAP_MS = 300;
const DOUBLE_PX = 30;
const DOUBLE_MS = 300;

/** The offset on one axis: content smaller than the view stays inside it, larger content leaves no gap at an edge. */
function bound(offset: number, start: number, length: number, view: number): number {
  const free = view - length;
  return Math.min(Math.max(start + offset, Math.min(0, free)), Math.max(0, free)) - start;
}

export function clampZoom(z: ZoomState, { view, content }: ZoomFrame): ZoomState {
  const scale = Math.min(MAX_SCALE, z.scale);
  if (scale < MIN_ZOOMED) return NO_ZOOM;
  return {
    scale,
    x: bound(z.x, content.left, content.width * scale, view.width),
    y: bound(z.y, content.top, content.height * scale, view.height),
  };
}

/** Scales to `scale` so that what is shown at `at` (view coordinates) stays there, then moves it by `by`. */
export function zoomAt(z: ZoomState, f: ZoomFrame, at: Point, scale: number, by: Point = { x: 0, y: 0 }): ZoomState {
  const next = Math.min(MAX_SCALE, Math.max(1, scale));
  const move = (pos: number, offset: number, start: number) => pos - start - ((pos - start - offset) / z.scale) * next;
  return clampZoom(
    { scale: next, x: move(at.x, z.x, f.content.left) + by.x, y: move(at.y, z.y, f.content.top) + by.y },
    f,
  );
}

export const panBy = (z: ZoomState, f: ZoomFrame, dx: number, dy: number): ZoomState =>
  z.scale > 1 ? clampZoom({ scale: z.scale, x: z.x + dx, y: z.y + dy }, f) : NO_ZOOM;

export const doubleTap = (z: ZoomState, f: ZoomFrame, at: Point): ZoomState =>
  z.scale > 1 ? NO_ZOOM : zoomAt(z, f, at, DOUBLE_TAP_SCALE);

/** Two fingers that started at `from` on the zoom `z` and are at `to` now. */
export function pinch(z: ZoomState, f: ZoomFrame, from: Fingers, to: Fingers): ZoomState {
  const by = { x: to.mid.x - from.mid.x, y: to.mid.y - from.mid.y };
  return zoomAt(z, f, from.mid, (z.scale * to.distance) / Math.max(1, from.distance), by);
}

const center = ({ view }: ZoomFrame): Point => ({ x: view.width / 2, y: view.height / 2 });

/** + and = zoom in, - out, 0 back; null for every other key. */
export function keyZoom(z: ZoomState, f: ZoomFrame, key: string): ZoomState | null {
  if (key === "0") return NO_ZOOM;
  if (key === "+" || key === "=") return zoomAt(z, f, center(f), z.scale * KEY_STEP);
  if (key === "-") return zoomAt(z, f, center(f), z.scale / KEY_STEP);
  return null;
}

/** With Ctrl, Cmd or Alt the keys belong to Obsidian. */
export const zoomKeyAllowed = (e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean =>
  !e.ctrlKey && !e.metaKey && !e.altKey;

export const wheelZoom = (z: ZoomState, f: ZoomFrame, at: Point, deltaY: number): ZoomState =>
  zoomAt(z, f, at, z.scale * Math.exp(-deltaY * WHEEL_RATE));

const near = (a: Point, b: Point, px: number) => Math.hypot(a.x - b.x, a.y - b.y) <= px;

export const isTap = (down: Press, up: Press): boolean => near(down, up, TAP_PX) && up.time - down.time <= TAP_MS;

export const isDoubleTap = (first: Press | null, second: Press): boolean =>
  !!first && near(first, second, DOUBLE_PX) && second.time - first.time <= DOUBLE_MS;
