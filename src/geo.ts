// Geography for the stores map and the route (issue #320, ADR 0012 "Stores on a map"). Pure functions without Obsidian, tested in tests/geo.test.ts
// and tests/geoRoute.test.ts: distance on the sphere, Web Mercator (the tile scheme of OpenStreetMap), fitting a view to points, the tiles a view
// needs and the size of a radius in pixels. Route order, travel estimate and the Google Maps link are in src/geoRoute.ts.

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Mean earth radius of the haversine formula, in km. */
export const EARTH_RADIUS_KM = 6371.0088;
/** Edge of an OpenStreetMap tile in pixels (not scaled for the device pixel ratio). */
export const TILE_SIZE = 256;
/** Tile zoom levels the map allows: 5 shows a region, 18 a street (OpenStreetMap serves up to 19). */
export const MIN_ZOOM = 5;
export const MAX_ZOOM = 18;
/** Web Mercator ends at this latitude (the tile square is cut there). */
export const MAX_LAT = 85.0511287798;
/** Circumference of the earth at the equator in metres (WGS84), for the pixel size of a radius. */
const EQUATOR_M = 40_075_016.686;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Is this a usable coordinate (finite numbers inside the globe)? */
export function isLatLng(p: unknown): p is LatLng {
  const q = p as Partial<LatLng> | null;
  return (
    !!q &&
    typeof q.lat === "number" &&
    typeof q.lng === "number" &&
    Number.isFinite(q.lat) &&
    Number.isFinite(q.lng) &&
    Math.abs(q.lat) <= 90 &&
    Math.abs(q.lng) <= 180
  );
}

/** Straight-line distance in km between two points (haversine). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Pixels of the whole world square at a (possibly fractional) zoom. */
export const worldSize = (zoom: number): number => TILE_SIZE * 2 ** zoom;

/** Pixel position on the world square at `zoom` (x to the east, y to the south; origin top left at 180 W, 85 N). */
export function toWorld(p: LatLng, zoom: number): { x: number; y: number } {
  const n = worldSize(zoom);
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, p.lat));
  const s = Math.sin(rad(lat));
  return { x: ((p.lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

/** The inverse of `toWorld`. */
export function fromWorld(w: { x: number; y: number }, zoom: number): LatLng {
  const n = worldSize(zoom);
  return { lat: deg(Math.atan(Math.sinh(Math.PI * (1 - (2 * w.y) / n)))), lng: (w.x / n) * 360 - 180 };
}

/** Metres one pixel covers at this latitude and zoom. */
export const metersPerPixel = (lat: number, zoom: number): number => (EQUATOR_M * Math.cos(rad(lat))) / worldSize(zoom);

/** Pixels a distance in km covers at this latitude and zoom (the radius circle). */
export const kmToPixels = (km: number, lat: number, zoom: number): number => (km * 1000) / metersPerPixel(lat, zoom);

export const clampZoom = (z: number): number => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));

export interface TileKey {
  z: number;
  x: number;
  y: number;
}

/** A tile of the view; `col` is its column before x wrapped around the globe (it places the tile on the screen). */
export interface PlacedTile extends TileKey {
  col: number;
}

/** Tiles that cover `size` pixels around `center` at integer zoom `z`, the layer scaled by `scale` (x wraps around the globe, y is cut), the middle one first. */
export function visibleTileKeys(center: LatLng, z: number, size: Size, scale = 1): PlacedTile[] {
  const n = 2 ** z;
  const c = toWorld(center, z);
  const halfW = size.w / 2 / scale;
  const halfH = size.h / 2 / scale;
  const x0 = Math.floor((c.x - halfW) / TILE_SIZE);
  const x1 = Math.floor((c.x + halfW) / TILE_SIZE);
  const y0 = Math.max(0, Math.floor((c.y - halfH) / TILE_SIZE));
  const y1 = Math.min(n - 1, Math.floor((c.y + halfH) / TILE_SIZE));
  const keys: PlacedTile[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) keys.push({ z, x: ((x % n) + n) % n, y, col: x });
  // The tile in the middle first, so that it is the first one asked for.
  const mid = { x: c.x / TILE_SIZE, y: c.y / TILE_SIZE };
  const dist = (k: PlacedTile) => (k.col + 0.5 - mid.x) ** 2 + (k.y + 0.5 - mid.y) ** 2;
  return keys.sort((a, b) => dist(a) - dist(b));
}

export interface Fit {
  center: LatLng;
  zoom: number;
}

/**
 * The view that shows all points with `padding` pixels around: the middle of their Mercator bounding box and the largest integer zoom
 * (within `minZoom`..`maxZoom`) at which the box fits. One point (or points on top of each other) get `singleZoom`. null without points.
 */
export function fitBounds(
  points: readonly LatLng[],
  size: Size,
  padding = 32,
  limits: { minZoom?: number; maxZoom?: number; singleZoom?: number } = {},
): Fit | null {
  const pts = points.filter(isLatLng);
  if (pts.length === 0) return null;
  const { minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM, singleZoom = 13 } = limits;
  const w = pts.map((p) => toWorld(p, 0));
  const lo = { x: Math.min(...w.map((p) => p.x)), y: Math.min(...w.map((p) => p.y)) };
  const hi = { x: Math.max(...w.map((p) => p.x)), y: Math.max(...w.map((p) => p.y)) };
  const spanX = hi.x - lo.x;
  const spanY = hi.y - lo.y;
  if (spanX === 0 && spanY === 0) return { center: pts[0], zoom: Math.max(minZoom, Math.min(maxZoom, singleZoom)) };
  const center = fromWorld({ x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 }, 0);
  const availW = Math.max(1, size.w - 2 * padding);
  const availH = Math.max(1, size.h - 2 * padding);
  for (let z = maxZoom; z > minZoom; z--) {
    const f = 2 ** z;
    if (spanX * f <= availW && spanY * f <= availH) return { center, zoom: z };
  }
  return { center, zoom: minZoom };
}

/** The four extreme points of a circle of `km` around `home` (north, south, east, west), to fit the radius into a view. */
export function circleExtent(home: LatLng, km: number): LatLng[] {
  const dLat = deg(km / EARTH_RADIUS_KM);
  const dLng = deg(km / (EARTH_RADIUS_KM * Math.cos(rad(home.lat))));
  const lat = (v: number) => Math.max(-MAX_LAT, Math.min(MAX_LAT, v));
  return [
    { lat: lat(home.lat + dLat), lng: home.lng },
    { lat: lat(home.lat - dLat), lng: home.lng },
    { lat: home.lat, lng: home.lng + dLng },
    { lat: home.lat, lng: home.lng - dLng },
  ];
}
