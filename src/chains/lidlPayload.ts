// Lidl, the town payload (issue #238, ADR 0012 "Markets"): the town page `/s/de-DE/filialen/<town>/` names a build id, and
// `/s/de-DE/filialen/<town>/_payload.json?_b=<build id>` holds the town's stores in devalue's flat form (one array, every value an index into it).
// This file decodes that form safely (no code, no prototype keys, a cap on size and depth) and reads the stores out of it: id (`objectNumber`),
// address, coordinates and the offer region (`marketingData.offerRegion`, null for a store without one: the national flyer, region "0").
// Only these fields are kept; opening hours, texts and images are dropped. Pure. Tests: tests/chains/lidlPayload.test.ts.

import { asRecord, cleanText } from "./common";
import type { Market } from "./types";

const MAX_VALUES = 60_000;
const MAX_DEPTH = 40;
const MAX_NODES = 80_000;
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
/** Wrappers that Nuxt's payload puts around a value; the value is what counts. */
const WRAPPERS = new Set(["Reactive", "ShallowReactive", "Ref", "ShallowRef"]);

/**
 * The value a devalue payload stands for, or undefined when the text is not one (not JSON, not an array, too large). Dates, sets, maps,
 * regular expressions and unknown tags come out as undefined; the payload of a store list has none of them.
 */
export function decodePayload(text: string): unknown {
  let flat: unknown;
  try {
    flat = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!Array.isArray(flat) || flat.length === 0 || flat.length > MAX_VALUES) return undefined;
  const memo = new Map<number, unknown>();
  const at = (index: unknown, depth: number): unknown => {
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= flat.length) return undefined;
    if (depth > MAX_DEPTH) return undefined;
    if (memo.has(index)) return memo.get(index);
    const raw: unknown = flat[index];
    if (Array.isArray(raw)) {
      if (typeof raw[0] === "string") {
        const wrapped = WRAPPERS.has(raw[0]) ? at(raw[1], depth + 1) : undefined;
        memo.set(index, wrapped);
        return wrapped;
      }
      const out: unknown[] = [];
      memo.set(index, out);
      for (const v of raw) out.push(at(v, depth + 1));
      return out;
    }
    const rec = asRecord(raw);
    if (rec) {
      const out: Record<string, unknown> = {};
      memo.set(index, out);
      for (const [k, v] of Object.entries(rec)) if (!BLOCKED_KEYS.has(k)) out[k] = at(v, depth + 1);
      return out;
    }
    memo.set(index, raw);
    return raw;
  };
  return at(0, 0);
}

const STORE_ID = /^[A-Z]{2}\d{3,6}$/;
const ZIP = /^\d{5}$/;
const REGION_CODE = /^\d{1,3}$/;

/** Rounded to 5 decimals (about a metre); only inside Germany's box, else undefined. */
const coordinate = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 1e5) / 1e5 : undefined;

/** Does the text read as an offer region code (1 to 3 digits; "0" is the national flyer, which a store list may give on purpose)? */
export const hasOfferRegion = (region: string | undefined): boolean => REGION_CODE.test(region ?? "");

/** The offer region as the code text, "0" for none (the national flyer); undefined for a value that is no region code. */
function regionOf(marketing: Record<string, unknown> | undefined): string | undefined {
  const v = marketing?.offerRegion;
  if (v === null || v === undefined) return "0";
  const text = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  return REGION_CODE.test(text) ? String(Number(text)) : undefined;
}

/** A store record of the payload as a market; null for anything that is not a valid, open or temporarily closed store. */
export function marketOfStore(value: unknown): Market | null {
  const s = asRecord(value);
  const a = asRecord(s?.address);
  if (!s || !a) return null;
  const id = typeof s.objectNumber === "string" ? s.objectNumber.trim() : "";
  const zip = typeof a.zip === "string" ? a.zip.trim() : "";
  const town = cleanText(a.city, 60);
  const region = regionOf(asRecord(s.marketingData));
  const status = asRecord(s.status)?.name;
  if (!STORE_ID.test(id) || !ZIP.test(zip) || !town || region === undefined || status === "permanently_closed")
    return null;
  const street = cleanText([cleanText(a.streetName, 60), cleanText(a.streetNumber, 10)].filter(Boolean).join(" "), 80);
  const lat = coordinate(a.latitude, 47, 55.5);
  const lon = coordinate(a.longitude, 5.5, 15.5);
  return {
    chain: "lidl",
    id,
    label: ["Lidl", street, `${zip} ${town}`].filter(Boolean).join(", "),
    ...(street ? { street } : {}),
    zip,
    town,
    region,
    ...(lat !== undefined && lon !== undefined ? { lat, lon } : {}),
  };
}

/** Adds a store to a map by id; where the id is already there, an entry with coordinates replaces one without (a payload lists a neighbour's stores without). */
export function mergeStore(into: Map<string, Market>, m: Market): void {
  const old = into.get(m.id);
  if (!old || (old.lat === undefined && m.lat !== undefined)) into.set(m.id, m);
}

/**
 * Every store of a decoded payload: the town's own stores (with coordinates) and the nearby ones (without), each once; where a store is
 * listed twice the entry with coordinates wins. Walks at most MAX_NODES values.
 */
export function storesOfPayload(payload: unknown): Market[] {
  const found = new Map<string, Market>();
  let nodes = 0;
  const walk = (v: unknown, depth: number): void => {
    if (nodes++ > MAX_NODES || depth > MAX_DEPTH) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const rec = asRecord(v);
    if (!rec) return;
    const m = typeof rec.objectNumber === "string" ? marketOfStore(rec) : null;
    if (m) mergeStore(found, m);
    for (const x of Object.values(rec)) if (typeof x === "object" && x !== null) walk(x, depth + 1);
  };
  walk(payload, 0);
  return [...found.values()];
}
