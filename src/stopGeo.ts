// Coordinates of the Stores note (issue #322, ADR 0012 D2 and D4): the Germany bounding box every stop source and every note is checked
// against, rounding, the text form of a coordinate pair and the straight-line distance used to tell which stops lie inside the radius.
// Pure, no Obsidian. Tested in tests/stopGeo.test.ts.

export interface LatLng {
  lat: number;
  lng: number;
}

/** The bounding box of Germany (west, south, east, north), ADR 0012 "Untrusted input": `5.8,47.2,15.1,55.1`. */
export const GERMANY = { west: 5.8, south: 47.2, east: 15.1, north: 55.1 } as const;

/** Is this a pair of finite numbers inside the Germany box? Anything else (NaN, Infinity, a point abroad) is not. */
export function inGermany(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lng >= GERMANY.west &&
    lng <= GERMANY.east &&
    lat >= GERMANY.south &&
    lat <= GERMANY.north
  );
}

/** `n` rounded to `decimals` places. */
export const roundTo = (n: number, decimals: number): number => {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
};

const NUMBER = String.raw`-?\d{1,3}(?:[.,]\d{1,15})?`;
const SINGLE = new RegExp(String.raw`^\s*${NUMBER}\s*$`);

/** One number as text ("52.5", "52,5"); undefined for anything else. */
export const parseNumber = (text: string): number | undefined =>
  SINGLE.test(text) ? Number(text.trim().replace(",", ".")) : undefined;

const PAIR = new RegExp(String.raw`^(${NUMBER})\s*[;,/\s]\s*(${NUMBER})$`);

/**
 * A coordinate pair as text: "52.52, 13.405", "52,52; 13,405" or "52.52 13.405" (latitude first, a comma is the decimal separator
 * only where it is followed by digits). Syntax only, no range check; undefined for anything else (words, `NaN`, exponents).
 */
export function parseCoordinates(text: string): LatLng | undefined {
  const m = PAIR.exec(text.trim());
  if (!m) return undefined;
  const lat = Number(m[1].replace(",", "."));
  const lng = Number(m[2].replace(",", "."));
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
}

/** A pair as the stops table writes it: five decimals with a point, latitude first. */
export const formatCoordinates = (p: LatLng): string => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

const rad = (d: number) => (d * Math.PI) / 180;

/** Straight-line distance in km on a sphere (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}
