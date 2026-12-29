// The view of the stores map as pure functions (issue #320): where a point lies on the screen, panning, zooming around a point (wheel, buttons,
// pinch), the tiles of the view with their pixel boxes, and the look of a chain's pin. The map component (src/ui/storeMap.tsx) holds the state and
// the gesture code; everything that can be calculated is here and tested in tests/mapView.test.ts.

import {
  TILE_SIZE,
  clampZoom,
  fromWorld,
  isLatLng,
  toWorld,
  visibleTileKeys,
  worldSize,
  type LatLng,
  type Size,
  type TileKey,
} from "./geo";
import type { Point } from "./gestures";

export type { Point };

export interface MapView {
  center: LatLng;
  /** Fractional while two fingers pinch; a whole number at rest. */
  zoom: number;
}

/** Screen position (pixels from the top left of the map box) of a coordinate. */
export function project(view: MapView, size: Size, p: LatLng): Point {
  const w = toWorld(p, view.zoom);
  const c = toWorld(view.center, view.zoom);
  return { x: size.w / 2 + (w.x - c.x), y: size.h / 2 + (w.y - c.y) };
}

/** The coordinate at a screen position. */
export function unproject(view: MapView, size: Size, pt: Point): LatLng {
  const c = toWorld(view.center, view.zoom);
  return fromWorld({ x: c.x + pt.x - size.w / 2, y: c.y + pt.y - size.h / 2 }, view.zoom);
}

/** Drags the map by `dx`, `dy` pixels (the map follows the finger); the centre stays on the globe, x wraps. */
export function panBy(view: MapView, dx: number, dy: number): MapView {
  const n = worldSize(view.zoom);
  const c = toWorld(view.center, view.zoom);
  const x = (((c.x - dx) % n) + n) % n;
  const y = Math.max(0, Math.min(n, c.y - dy));
  return { center: fromWorld({ x, y }, view.zoom), zoom: view.zoom };
}

/** Sets the zoom (within the limits) so that the coordinate under `pt` stays under `pt`. */
export function zoomAt(view: MapView, size: Size, pt: Point, zoom: number): MapView {
  const z = clampZoom(zoom);
  const geo = unproject(view, size, pt);
  const w = toWorld(geo, z);
  return { center: fromWorld({ x: w.x - (pt.x - size.w / 2), y: w.y - (pt.y - size.h / 2) }, z), zoom: z };
}

/** The zoom of a pinch: one zoom level per doubling of the distance between the two fingers. */
export const pinchZoom = (startZoom: number, startDist: number, dist: number): number =>
  startDist > 0 && dist > 0 ? clampZoom(startZoom + Math.log2(dist / startDist)) : startZoom;

export interface TilePlacement {
  key: TileKey;
  /** Screen box in CSS pixels, edges rounded to whole device pixels so that neighbours leave no seam. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The tiles of the view and where they go. The tile layer has the integer zoom nearest to the view's and is scaled by the rest (while a pinch is
 * running); at rest the scale is 1 and the tiles are 256 px.
 */
export function tilePlacements(view: MapView, size: Size, dpr = 1): { zoom: number; tiles: TilePlacement[] } {
  const zoom = Math.round(clampZoom(view.zoom));
  const scale = 2 ** (view.zoom - zoom);
  const c = toWorld(view.center, zoom);
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const at = (n: number, origin: number, half: number) => snap(half + (n * TILE_SIZE - origin) * scale);
  const tiles = visibleTileKeys(view.center, zoom, size, scale).map((t) => {
    const left = at(t.col, c.x, size.w / 2);
    const top = at(t.y, c.y, size.h / 2);
    return {
      key: { z: t.z, x: t.x, y: t.y },
      left,
      top,
      width: at(t.col + 1, c.x, size.w / 2) - left,
      height: at(t.y + 1, c.y, size.h / 2) - top,
    };
  });
  return { zoom, tiles };
}

/** Colours of the pins, dark enough for white letters; assigned to the chains in alphabetical order so that no two chains on a page share one. */
export const PIN_COLORS = [
  "#2b6cb0",
  "#b4470f",
  "#2f7d4f",
  "#7b3fa0",
  "#8a5a0b",
  "#0e7490",
  "#b0245f",
  "#4b5563",
] as const;

/** A colour for each chain name (alphabetical order of the distinct names, case ignored). */
export function chainColors(chains: readonly string[]): Map<string, string> {
  const names = [...new Set(chains)].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  return new Map(names.map((n, i) => [n, PIN_COLORS[i % PIN_COLORS.length]]));
}

/** The letters on a pin: the first letter of up to two words ("Aldi Nord" gives "AN", "Lidl" gives "L"). */
export function chainInitials(chain: string): string {
  const letters = chain
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0] ?? "")
    .join("");
  return (letters || "?").toLocaleUpperCase();
}

/**
 * The number of each used stop in the route (1, 2, ...) in visiting order, for the pins and the list alike. Ids in `route` without a stop,
 * unused stops and stops without usable coordinates get no number and leave no gap.
 */
export function routeNumbers(
  stops: readonly (LatLng & { id: string; used: boolean })[],
  route: readonly string[],
): Map<string, number> {
  const byId = new Map(stops.map((s) => [s.id, s]));
  const out = new Map<string, number>();
  for (const id of route) {
    const s = byId.get(id);
    if (s && s.used && isLatLng(s) && !out.has(id)) out.set(id, out.size + 1);
  }
  return out;
}
