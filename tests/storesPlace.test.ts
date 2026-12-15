// Place, coordinates and radius in the front matter of the Stores note (#322, ADR 0012 D2).
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RADIUS,
  PLACE_KEYS,
  RADII,
  applyPlace,
  frontMatterOf,
  checkPlaceChange,
  readPlace,
} from "../src/storesPlace";

describe("reading", () => {
  it("is the default radius and nothing else without front matter", () => {
    expect(readPlace(undefined)).toEqual({ radius: DEFAULT_RADIUS, invalid: [] });
    expect(readPlace({})).toEqual({ radius: 15, invalid: [] });
  });
  it("reads both languages", () => {
    const en = readPlace({ place: "10115 Berlin", "place-coordinates": [52.52, 13.41], radius: 20 });
    const de = readPlace({ ort: "10115 Berlin", "ort-koordinaten": [52.52, 13.41], umkreis: 20 });
    expect(en).toEqual({ text: "10115 Berlin", coords: { lat: 52.52, lng: 13.41 }, radius: 20, invalid: [] });
    expect(de).toEqual(en);
  });
  it("rounds coordinates to 2 decimals, never keeps a street-level position", () => {
    expect(readPlace({ "place-coordinates": [52.523456, 13.409876] }).coords).toEqual({ lat: 52.52, lng: 13.41 });
    expect(readPlace({ "place-coordinates": "52.5234, 13.4098" }).coords).toEqual({ lat: 52.52, lng: 13.41 });
    expect(readPlace({ "place-coordinates": ["52,5234", "13,4098"] }).coords).toEqual({ lat: 52.52, lng: 13.41 });
  });
  it("takes a postcode that YAML read as a number, with its leading zero", () => {
    expect(readPlace({ place: 1067 }).text).toBe("01067");
    expect(readPlace({ place: 10115 }).text).toBe("10115");
  });
  it("cuts the place text and strips line breaks and control characters", () => {
    const nul = String.fromCharCode(0);
    const rtl = String.fromCharCode(0x202e);
    const t = readPlace({ place: `Köln\n${nul}${rtl}evil ${"x".repeat(200)}` }).text!;
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t.startsWith("Köln evil")).toBe(true);
    expect(t.includes("\n") || t.includes(nul) || t.includes(rtl)).toBe(false);
  });
  it("reads a radius from the allowed values, as number or text", () => {
    for (const r of RADII) expect(readPlace({ radius: r }).radius).toBe(r);
    expect(readPlace({ radius: "10" }).radius).toBe(10);
    expect(readPlace({ radius: "30 km" }).radius).toBe(30);
  });
  it("does not use hostile values, falls back and reports the field", () => {
    const r = readPlace({
      place: { a: 1 },
      "place-coordinates": [48.85, 2.35],
      radius: 99999,
    });
    expect(r).toEqual({ radius: 15, invalid: ["text", "coordinates", "radius"] });
    for (const radius of [-5, 0, 7, 1e9, Infinity, NaN, "huge", "15; rm", [15], true])
      expect(readPlace({ radius })).toMatchObject({ radius: 15, invalid: ["radius"] });
    for (const c of [[NaN, 13], [52, Infinity], ["a", "b"], [52], "52.5", { lat: 52, lng: 13 }, [90, 13], 5, true])
      expect(readPlace({ "place-coordinates": c }).coords).toBeUndefined();
    expect(readPlace({ place: 123456789 }).invalid).toEqual(["text"]);
    expect(readPlace({ place: true }).invalid).toEqual(["text"]);
    expect(readPlace({ place: ["a"] }).invalid).toEqual(["text"]);
  });
  it("treats empty values as not set, not as invalid", () => {
    expect(readPlace({ place: "", "place-coordinates": [], radius: null })).toEqual({ radius: 15, invalid: [] });
  });
  it("takes the other language's key when the first one holds nothing usable", () => {
    expect(readPlace({ radius: 99, umkreis: 10 })).toMatchObject({ radius: 10, invalid: [] });
  });
  it("ignores keys inherited from the prototype", () => {
    expect(readPlace(Object.create({ place: "x", radius: 5 }) as Record<string, unknown>)).toEqual({
      radius: 15,
      invalid: [],
    });
  });
});

describe("writing", () => {
  it("writes the keys of the note language into an empty front matter, coordinates as a list", () => {
    const fm: Record<string, unknown> = {};
    expect(
      applyPlace(fm, "de", { text: "10115 Berlin", coords: { lat: 52.523, lng: 13.4098 }, radius: 10 }),
    ).toBeUndefined();
    expect(fm).toEqual({ ort: "10115 Berlin", "ort-koordinaten": [52.52, 13.41], umkreis: 10 });
    const en: Record<string, unknown> = {};
    applyPlace(en, "en", { text: "x", coords: { lat: 52.5, lng: 13.4 }, radius: 5 });
    expect(en).toEqual({ place: "x", "place-coordinates": [52.5, 13.4], radius: 5 });
  });
  it("changes only the fields given and only their keys", () => {
    const fm: Record<string, unknown> = { title: "Mine", tags: ["a"], ort: "alt", umkreis: 5, other: { deep: 1 } };
    applyPlace(fm, "en", { radius: 20 });
    expect(fm).toEqual({ title: "Mine", tags: ["a"], ort: "alt", umkreis: 20, other: { deep: 1 } });
  });
  it("uses the key the note already has, whatever the note language", () => {
    const fm: Record<string, unknown> = { place: "old" };
    applyPlace(fm, "de", { text: "neu" });
    expect(fm).toEqual({ place: "neu" });
  });
  it("what is written is what is read, also with both languages present", () => {
    const fm: Record<string, unknown> = { place: "a", ort: "b" };
    applyPlace(fm, "de", { text: "c" });
    expect(readPlace(fm).text).toBe("c");
  });
  it("null removes the field in both languages, empty text removes the place", () => {
    const fm: Record<string, unknown> = { place: "a", ort: "b", "ort-koordinaten": [52, 13], radius: 10 };
    applyPlace(fm, "en", { text: null, coords: null });
    expect(fm).toEqual({ radius: 10 });
    const g: Record<string, unknown> = { place: "a" };
    applyPlace(g, "en", { text: "  \n " });
    expect(g).toEqual({});
  });
  it("writes nothing and names the field when a value is not allowed", () => {
    const base = { place: "keep", radius: 10 };
    for (const [change, field] of [
      [{ radius: 99999 }, "radius"],
      [{ radius: 12 }, "radius"],
      [{ radius: NaN }, "radius"],
      [{ coords: { lat: 48.85, lng: 2.35 } }, "coordinates"],
      [{ coords: { lat: NaN, lng: 10 } }, "coordinates"],
      [{ text: 5 as unknown as string }, "text"],
      [{ text: "ok", radius: 3 }, "radius"],
    ] as const) {
      const fm: Record<string, unknown> = { ...base };
      expect(applyPlace(fm, "en", change)).toBe(field);
      expect(fm).toEqual(base);
    }
  });
  it("checks without touching anything", () => {
    expect(checkPlaceChange({ coords: { lat: 52.5234, lng: 13.4098 } })).toEqual({
      ok: true,
      change: { coords: { lat: 52.52, lng: 13.41 } },
    });
  });
  it("has the same keys for reading and writing", () => {
    expect(PLACE_KEYS.en.text).toBe("place");
    expect(PLACE_KEYS.de.radius).toBe("umkreis");
  });
});

describe("the postcode of the place (#645)", () => {
  it("is read from both languages, as text or as a number with its leading zero, and from nowhere else", () => {
    expect(readPlace({ "place-postcode": "50667" }).postcode).toBe("50667");
    expect(readPlace({ "ort-plz": "01067" }).postcode).toBe("01067");
    expect(readPlace({ "ort-plz": 1067 }).postcode).toBe("01067");
    expect(readPlace({ "ort-plz": " 50667 " }).postcode).toBe("50667");
    expect(readPlace({ place: "50667 Köln" }).postcode).toBeUndefined();
    expect(readPlace(undefined).postcode).toBeUndefined();
  });
  it("does not use a value that is no five digit postcode and reports the field, not repaired", () => {
    for (const bad of ["5066", "506677", "Köln", "50667 Köln", 123456, -50667, 5066.5, ["50667"]]) {
      const r = readPlace({ "ort-plz": bad });
      expect(r.postcode).toBeUndefined();
      expect(r.invalid).toEqual(["postcode"]);
    }
    expect(readPlace({ "ort-plz": "", "place-postcode": null }).invalid).toEqual([]);
  });
  it("is written in the key of the note language, or in the key the note has, and read back", () => {
    const de: Record<string, unknown> = {};
    expect(applyPlace(de, "de", { text: "50667 Köln", postcode: "50667" })).toBeUndefined();
    expect(de).toEqual({ ort: "50667 Köln", "ort-plz": "50667" });
    const en: Record<string, unknown> = {};
    applyPlace(en, "en", { postcode: "01067" });
    expect(en).toEqual({ "place-postcode": "01067" });
    const own: Record<string, unknown> = { "place-postcode": "10115" };
    applyPlace(own, "de", { postcode: "50667" });
    expect(own).toEqual({ "place-postcode": "50667" });
    expect(readPlace(own).postcode).toBe("50667");
  });
  it("null removes it in both languages; a change without it leaves it alone", () => {
    const fm: Record<string, unknown> = { "place-postcode": "10115", "ort-plz": "50667", radius: 10 };
    applyPlace(fm, "en", { radius: 20 });
    expect(fm).toEqual({ "place-postcode": "10115", "ort-plz": "50667", radius: 20 });
    applyPlace(fm, "en", { postcode: null });
    expect(fm).toEqual({ radius: 20 });
  });
  it("writes nothing for anything but five digits, and names the field", () => {
    for (const bad of ["5066", "506677", "Köln", "50667 Köln", "", " 50667", 50667 as unknown as string]) {
      const fm: Record<string, unknown> = { place: "keep" };
      expect(applyPlace(fm, "en", { text: "x", postcode: bad })).toBe("postcode");
      expect(fm).toEqual({ place: "keep" });
    }
  });
  it("has a key in each language that is not one of the other fields", () => {
    expect([PLACE_KEYS.en.postcode, PLACE_KEYS.de.postcode]).toEqual(["place-postcode", "ort-plz"]);
  });
});

describe("the town of the place (#645)", () => {
  it("is read and written like the other fields, both languages, and removed with null", () => {
    expect(readPlace({ "ort-stadt": "Köln" }).town).toBe("Köln");
    expect(readPlace({ "place-town": "Hamm" }).town).toBe("Hamm");
    const fm: Record<string, unknown> = {};
    expect(applyPlace(fm, "de", { town: "Köln" })).toBeUndefined();
    expect(fm).toEqual({ "ort-stadt": "Köln" });
    applyPlace(fm, "de", { town: null });
    expect(fm).toEqual({});
    expect([PLACE_KEYS.en.town, PLACE_KEYS.de.town]).toEqual(["place-town", "ort-stadt"]);
  });
  it("is one plain name: a street, a postcode or a list of parts is not used, reported, and not written", () => {
    for (const bad of ["Hauptstr. 1", "50667 Köln", "Köln, NRW", 5, ["Köln"]]) {
      expect(readPlace({ "ort-stadt": bad }).town).toBeUndefined();
      expect(readPlace({ "ort-stadt": bad }).invalid).toEqual(["town"]);
    }
    const fm: Record<string, unknown> = {};
    expect(applyPlace(fm, "en", { town: "Hauptstr. 1" })).toBe("town");
    expect(fm).toEqual({});
  });
});

describe("frontMatterOf (the fallback reader)", () => {
  const read = (...fm: string[]) => frontMatterOf(["---", ...fm, "---", "# Stores"]);
  it("reads single quotes, with '' as one apostrophe", () => {
    expect(read("ort: '01067'", "place: 'Halle (Saale)'", "x: 'it''s'")).toEqual({
      ort: "01067",
      place: "Halle (Saale)",
      x: "it's",
    });
  });
  it("drops a trailing comment, outside quotes only", () => {
    expect(read("umkreis: 10 # km", 'ort: "a # b" # c', "ort-koordinaten: [52.52, 13.41] # x")).toEqual({
      umkreis: "10",
      ort: "a # b",
      "ort-koordinaten": ["52.52", "13.41"],
    });
    expect(readPlace(read("umkreis: 10 # km"))).toMatchObject({ radius: 10, invalid: [] });
  });
  it("reads null and ~ as no value", () => {
    expect(readPlace(read("ort: null", "place: ~"))).toEqual({ radius: 15, invalid: [] });
  });
  it("reports a value it cannot read instead of dropping it", () => {
    expect(readPlace(read('ort: "\\x41"', "umkreis: 'a")).invalid).toEqual(["text", "radius"]);
  });
});
