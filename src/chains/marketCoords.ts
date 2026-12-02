// Coordinates of a store from a chain's own list (issue #325, ADR 0012 D5 and "Untrusted input"): numbers or numeric strings as the lists
// write them (Penny `"53.03672"`, Kaufland `"51.6657473"`, Aldi Nord `53.692663`), accepted only as finite numbers inside the Germany box
// (`5.8,47.2,15.1,55.1`) and rounded to 5 decimals; anything else gives no coordinates (the store stays in the list, "not on the route").
// Pure. Tested in tests/chains/marketCoords.test.ts.

import { inGermany, parseNumber, roundTo } from "../stopGeo";

const numberOf = (v: unknown): number | undefined =>
  typeof v === "number" ? v : typeof v === "string" ? parseNumber(v) : undefined;

/** `{ lat, lon }` (5 decimals) for a pair a list gives; undefined when a value is no number, not finite or the point lies outside Germany. */
export function marketCoords(lat: unknown, lng: unknown): { lat: number; lon: number } | undefined {
  const la = numberOf(lat);
  const lo = numberOf(lng);
  if (la === undefined || lo === undefined || !inGermany(la, lo)) return undefined;
  return { lat: roundTo(la, 5), lon: roundTo(lo, 5) };
}
