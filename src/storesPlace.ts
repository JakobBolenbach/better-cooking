// Place and radius in the front matter of the Stores note (issue #322, ADR 0012 D2): the place as typed and confirmed (postcode and/or town),
// its coordinates rounded to 2 decimals (about 1 km, never a street address), the postcode and the town of the place where the lookup or the typed text gave them (nothing finer, #645: REWE and
// EDEKA are asked by postcode) and the radius in km. Keys follow the bilingual pattern of the
// plugin: both languages are read, a key the note already has is written, otherwise the key of the note language. Everything in front matter
// is untrusted (a sync, the user, another tool): a value that does not pass is not used and reported, never repaired. Reading takes the
// front matter as an object, writing changes exactly the keys of the field it is given (the caller runs it inside `processFrontMatter`).
// Pure, no Obsidian. Tested in tests/storesPlace.test.ts.

import { cutText, plainLine } from "./lineEscape";
import { frontMatter } from "./priceCatalogHeader";
import type { NoteLang } from "./noteFormat";
import { inGermany, parseCoordinates, parseNumber, roundTo, type LatLng } from "./stopGeo";

/** The radii the page offers (km) and the one used when the note has none (ADR 0012 D2). */
export const RADII = [5, 10, 15, 20, 30] as const;
export const DEFAULT_RADIUS = 15;

/** The longest place text kept. */
const PLACE_MAX = 80;

export type PlaceField = "text" | "coordinates" | "radius" | "postcode" | "town";

/** The front matter key of each field, per note language. */
export const PLACE_KEYS: Record<NoteLang, Record<PlaceField, string>> = {
  en: {
    text: "place",
    coordinates: "place-coordinates",
    radius: "radius",
    postcode: "place-postcode",
    town: "place-town",
  },
  de: { text: "ort", coordinates: "ort-koordinaten", radius: "umkreis", postcode: "ort-plz", town: "ort-stadt" },
};

/** Where a field is looked for, in this order (reading and writing agree, so what is written is what is read). */
const keysOf = (field: PlaceField): string[] => [PLACE_KEYS.en[field], PLACE_KEYS.de[field]];

export interface Place {
  /** The place as typed (cut, one line); undefined when the note has none. */
  text?: string;
  /** Rounded to 2 decimals, inside Germany; undefined when the note has none or its value is not usable. */
  coords?: LatLng;
  /** The five digit postcode of the place, as saved with it (the lookup's, or a typed one); undefined when the note has none or its value is not usable. */
  postcode?: string;
  /** The town of the place (the lookup's city, as coarse as the place itself, never a street or a place of interest): what EDEKA is asked with when the place has no postcode (#645). */
  town?: string;
  /** One of `RADII`; `DEFAULT_RADIUS` when the note has none or its value is not usable. */
  radius: number;
  /** Fields that have a value in the note that cannot be used (so the page can say it, "not repaired"). */
  invalid: PlaceField[];
}

/** Place text from a front matter value: a string, or a whole number (YAML reads a postcode as a number, and drops a leading zero). */
function textOf(v: unknown): string | undefined {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 && v < 100000 ? String(v).padStart(5, "0") : undefined;
  if (typeof v !== "string") return undefined;
  return cutText(plainLine(v), PLACE_MAX).trim() || undefined;
}

const num = (x: unknown): number | undefined =>
  typeof x === "number" ? x : typeof x === "string" ? parseNumber(x) : undefined;

/** Rounded coordinates from a list of two numbers or a text "lat, lng"; undefined when they are not a pair inside Germany. */
function coordsOf(v: unknown): LatLng | undefined {
  let pair: LatLng | undefined;
  if (Array.isArray(v) && v.length === 2) {
    const [lat, lng] = [num(v[0]), num(v[1])];
    if (lat !== undefined && lng !== undefined) pair = { lat, lng };
  } else if (typeof v === "string") pair = parseCoordinates(v);
  if (!pair || !inGermany(pair.lat, pair.lng)) return undefined;
  const lat = roundTo(pair.lat, 2);
  const lng = roundTo(pair.lng, 2);
  return inGermany(lat, lng) ? { lat, lng } : undefined;
}

/** A postcode from a five digit text or a whole number (YAML drops a leading zero); undefined for anything else. */
function postcodeOf(v: unknown): string | undefined {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 && v < 100000 ? String(v).padStart(5, "0") : undefined;
  return typeof v === "string" && /^\d{5}$/.test(v.trim()) ? v.trim() : undefined;
}

/** A town: one plain line of at most 60 characters without a digit or a comma (so no street, no postcode and no list of parts); undefined for anything else. */
function townOf(v: unknown): string | undefined {
  const t = typeof v === "string" ? cutText(plainLine(v), 60).trim() : "";
  return t && !/[\d,]/.test(t) ? t : undefined;
}

/** A radius from a number or a text ("15", "15 km"); only the values of `RADII` pass. */
function radiusOf(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(/^\s*(\d{1,3})\s*(?:km)?\s*$/i.exec(v)?.[1]) : v;
  return typeof n === "number" && (RADII as readonly number[]).includes(n) ? n : undefined;
}

const present = (v: unknown): boolean => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);

/** The value of a field: the first key (English, then German) whose value can be used; `bad` when keys have values and none can. */
function pick<T>(
  fm: Record<string, unknown>,
  field: PlaceField,
  read: (v: unknown) => T | undefined,
): { value?: T; bad: boolean } {
  let bad = false;
  for (const k of keysOf(field)) {
    if (!Object.prototype.hasOwnProperty.call(fm, k) || !present(fm[k])) continue;
    const value = read(fm[k]);
    if (value !== undefined) return { value, bad: false };
    bad = true;
  }
  return { bad };
}

/** A value that cannot be read as the text it says (a bad escape): it counts as present, so it is reported and not dropped. */
const UNREADABLE = Number.NaN;

/** The text without a trailing YAML comment (` #` outside quotes). */
function stripComment(v: string): string {
  let quote = "";
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (quote) {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) quote = "";
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s[,]/.test(v[i - 1]))) quote = c;
    else if (c === "#" && (i === 0 || /\s/.test(v[i - 1]))) return v.slice(0, i).trim();
  }
  return v.trim();
}

/** One YAML scalar of the simple kind: single or double quoted text, `null` and `~` (no value), otherwise the text. */
function scalar(raw: string): string | null | number {
  const v = stripComment(raw);
  if (v === "" || v === "~" || /^null$/i.test(v)) return null;
  if (v.startsWith("'")) return /^'((?:[^']|'')*)'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : UNREADABLE;
  if (!v.startsWith('"')) return v;
  try {
    const s: unknown = JSON.parse(v);
    return typeof s === "string" ? s : UNREADABLE;
  } catch {
    return UNREADABLE;
  }
}

/**
 * The front matter of a note's text as an object (flat `key: value` lines and block or `[a, b]` lists; quotes, comments, `null` handled).
 * It is the fallback for a note that Obsidian's metadata cache has no entry for yet (a note just created); the cache, which reads real YAML,
 * is taken first. Undefined when the note has no front matter of this simple shape.
 */
export function frontMatterOf(lines: string[]): Record<string, unknown> | undefined {
  const read = frontMatter(lines);
  if (!read) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of read.fm) {
    if (Array.isArray(v)) out[k] = v.map(scalar);
    else {
      const t = stripComment(v);
      out[k] = /^\[.*\]$/.test(t) ? t.slice(1, -1).split(",").map(scalar) : scalar(v);
    }
  }
  return out;
}

/** Place, coordinates and radius from the front matter of the Stores note (undefined: no front matter). */
export function readPlace(fm: Record<string, unknown> | undefined): Place {
  const f = fm ?? {};
  const text = pick(f, "text", textOf);
  const coords = pick(f, "coordinates", coordsOf);
  const radius = pick(f, "radius", radiusOf);
  const postcode = pick(f, "postcode", postcodeOf);
  const town = pick(f, "town", townOf);
  const invalid = (["text", "coordinates", "radius", "postcode", "town"] as const).filter(
    (k) => ({ text, coordinates: coords, radius, postcode, town })[k].bad,
  );
  return {
    ...(text.value !== undefined ? { text: text.value } : {}),
    ...(coords.value ? { coords: coords.value } : {}),
    ...(postcode.value ? { postcode: postcode.value } : {}),
    ...(town.value ? { town: town.value } : {}),
    radius: radius.value ?? DEFAULT_RADIUS,
    invalid,
  };
}

/** What the page changes: a field that is not given stays as it is, `null` removes it. */
export interface PlaceChange {
  text?: string | null;
  coords?: LatLng | null;
  radius?: number;
  /** Five digits; `null` removes it. */
  postcode?: string | null;
  /** The town of the place; `null` removes it. */
  town?: string | null;
}

export type PlaceCheck = { ok: true; change: PlaceChange } | { ok: false; field: PlaceField };

/** The change as it will be written (text cut and cleaned, coordinates rounded to 2 decimals), or the first field that is not allowed. */
export function checkPlaceChange(change: PlaceChange): PlaceCheck {
  const out: PlaceChange = {};
  if (change.text !== undefined) {
    if (change.text === null) out.text = null;
    else if (typeof change.text !== "string") return { ok: false, field: "text" };
    else out.text = textOf(change.text) ?? null;
  }
  if (change.coords !== undefined) {
    if (change.coords === null) out.coords = null;
    else {
      const rounded = coordsOf([change.coords.lat, change.coords.lng]);
      if (!rounded) return { ok: false, field: "coordinates" };
      out.coords = rounded;
    }
  }
  if (change.radius !== undefined) {
    if (radiusOf(change.radius) === undefined) return { ok: false, field: "radius" };
    out.radius = change.radius;
  }
  if (change.town !== undefined) {
    if (change.town === null) out.town = null;
    else {
      const town = townOf(change.town);
      if (!town) return { ok: false, field: "town" };
      out.town = town;
    }
  }
  if (change.postcode !== undefined) {
    if (change.postcode === null) out.postcode = null;
    else {
      const zip = typeof change.postcode === "string" && /^\d{5}$/.test(change.postcode) ? change.postcode : undefined;
      if (!zip) return { ok: false, field: "postcode" };
      out.postcode = zip;
    }
  }
  return { ok: true, change: out };
}

/**
 * Writes the change into the front matter object, only the keys of the fields given: an existing key (either language) is changed,
 * otherwise the key of `lang` is added, `null` removes the key in both languages. Nothing is written when a value is not allowed
 * (the field is returned). The caller runs it inside `processFrontMatter`, so the YAML is never built by hand.
 */
export function applyPlace(fm: Record<string, unknown>, lang: NoteLang, change: PlaceChange): PlaceField | undefined {
  const checked = checkPlaceChange(change);
  if (!checked.ok) return checked.field;
  const set = (field: PlaceField, value: unknown) => {
    const keys = keysOf(field);
    if (value === null) {
      for (const k of keys) delete fm[k];
      return;
    }
    fm[keys.find((k) => Object.prototype.hasOwnProperty.call(fm, k)) ?? PLACE_KEYS[lang][field]] = value;
  };
  const c = checked.change;
  if (c.text !== undefined) set("text", c.text);
  if (c.coords !== undefined) set("coordinates", c.coords && [c.coords.lat, c.coords.lng]);
  if (c.radius !== undefined) set("radius", c.radius);
  if (c.postcode !== undefined) set("postcode", c.postcode);
  if (c.town !== undefined) set("town", c.town);
  return undefined;
}
