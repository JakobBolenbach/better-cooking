import { describe, expect, it } from "vitest";
import { aldiNord } from "../../src/chains/aldiNord";
import { aldiNordRegion, splitByAldiRegion } from "../../src/chains/aldiRegion";
import { ALDI_NORD_PREFIX_DIGITS } from "../../src/chains/aldiNordPrefixes";
import { aldiSued } from "../../src/chains/aldiSued";
import { penny } from "../../src/chains/penny";

const ALL = [aldiNord, aldiSued, penny];
const ids = (list: readonly { id: string }[]): string[] => list.map((c) => c.id);

describe("Aldi Nord region by postcode prefix", () => {
  it("says yes for a prefix with a store and no for one without", () => {
    expect(aldiNordRegion("25436")).toBe(true); // Uetersen
    expect(aldiNordRegion("34117")).toBe(true); // Kassel
    expect(aldiNordRegion("10115")).toBe(true); // Berlin
    expect(aldiNordRegion("78224")).toBe(false); // Singen
    expect(aldiNordRegion("80331")).toBe(false); // München
    expect(aldiNordRegion("50667")).toBe(false); // Köln
  });
  it("uses the first three digits, so a part of a postcode is enough", () => {
    expect(aldiNordRegion("782")).toBe(false);
    expect(aldiNordRegion("7822")).toBe(false);
    expect(aldiNordRegion("254")).toBe(true);
  });
  it("knows nothing for fewer than three digits or no postcode", () => {
    expect(aldiNordRegion(undefined)).toBeUndefined();
    expect(aldiNordRegion("")).toBeUndefined();
    expect(aldiNordRegion("78")).toBeUndefined();
    expect(aldiNordRegion("ab")).toBeUndefined();
  });
  it("keeps the generated list well-formed: 326 prefixes, two-digit keys, sorted third digits", () => {
    let n = 0;
    for (const [two, third] of Object.entries(ALDI_NORD_PREFIX_DIGITS)) {
      expect(two).toMatch(/^\d{2}$/);
      expect(third).toMatch(/^\d{1,10}$/);
      expect([...third].sort().join("")).toBe(third);
      expect(new Set(third).size).toBe(third.length);
      n += third.length;
    }
    expect(n).toBe(326);
  });
});

describe("what Find stores offers", () => {
  it("offers Aldi Süd and hides Aldi Nord with a reason where Aldi Nord has no stores (Singen)", () => {
    const r = splitByAldiRegion(ALL, "78224");
    expect(ids(r.offered)).toEqual(["aldi-sued", "penny"]);
    expect(r.hidden.map((h) => [h.chain.id, h.why])).toEqual([["aldi-nord", "nordNoStores"]]);
  });
  it("offers Aldi Nord and hides Aldi Süd inside the region of Aldi Nord", () => {
    const r = splitByAldiRegion(ALL, "34117");
    expect(ids(r.offered)).toEqual(["aldi-nord", "penny"]);
    expect(r.hidden.map((h) => [h.chain.id, h.why])).toEqual([["aldi-sued", "suedNordRegion"]]);
  });
  it("offers both with a town and no postcode, or with too few digits", () => {
    for (const zip of [undefined, "", "78"]) {
      const r = splitByAldiRegion(ALL, zip);
      expect(ids(r.offered)).toEqual(["aldi-nord", "aldi-sued", "penny"]);
      expect(r.hidden).toEqual([]);
    }
  });
  it("never hides another chain", () => {
    expect(ids(splitByAldiRegion([penny], "78224").offered)).toEqual(["penny"]);
  });
});
