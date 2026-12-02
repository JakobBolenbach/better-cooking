import { describe, expect, it } from "vitest";
import { aldiNord } from "../../src/chains/aldiNord";
import { aldiRegion, splitByAldiRegion } from "../../src/chains/aldiRegion";
import { ALDI_NORD_STORES } from "../../src/chains/aldiNordPrefixes";
import { aldiSued } from "../../src/chains/aldiSued";
import { penny } from "../../src/chains/penny";

const ALL = [aldiNord, aldiSued, penny];
const ids = (list: readonly { id: string }[]): string[] => list.map((c) => c.id);

describe("Aldi region by postcode", () => {
  it("is Aldi Süd where the whole two-digit group has no Aldi Nord store", () => {
    expect(aldiRegion("78224")).toBe("sued"); // Singen
    expect(aldiRegion("80331")).toBe("sued"); // München
    expect(aldiRegion("50667")).toBe("sued"); // Köln
    expect(aldiRegion("70173")).toBe("sued"); // Stuttgart
  });
  it("is Aldi Nord where the prefix has several stores in a dense group", () => {
    expect(aldiRegion("25436")).toBe("nord"); // Uetersen
    expect(aldiRegion("34117")).toBe("nord"); // Kassel
    expect(aldiRegion("10115")).toBe("nord"); // Berlin
    expect(aldiRegion("20095")).toBe("unsure"); // Hamburg: group 20 has only 10 stores in the list
  });
  it("is unsure inside Aldi Nord's area where a prefix has no store (Binz, Lemwerder)", () => {
    expect(aldiRegion("18609")).toBe("unsure"); // Binz on Rügen: group 18 has stores, prefix 186 none
    expect(aldiRegion("27809")).toBe("unsure"); // Lemwerder: group 27, prefix 278 none
  });
  it("is unsure at the border where one store makes the prefix (Fulda, Ratingen, Mettmann)", () => {
    expect(aldiRegion("36037")).toBe("unsure"); // Fulda: prefix 360 has one store (Hünfeld)
    expect(aldiRegion("40822")).toBe("unsure"); // Mettmann
    expect(aldiRegion("40878")).toBe("unsure"); // Ratingen
  });
  it("goes only by Aldi Nord's own store list: a prefix with many Aldi Nord stores stays Aldi Nord's area even at a border", () => {
    // Weilburg and Siegen have Aldi Nord stores and also Aldi Süd stores; the list of Aldi Nord cannot say so, and no other data is shipped.
    // Aldi Süd is then "not offered as a result" with its own Add row under the reason, so a wrong guess is one tap away.
    for (const zip of ["35781", "57072"]) expect(aldiRegion(zip), zip).toBe("nord");
    expect(splitByAldiRegion(ALL, "35781").hidden.map((h) => h.chain.id)).toEqual(["aldi-sued"]);
  });
  it("uses the first three digits, so a part of a postcode is enough", () => {
    expect(aldiRegion("782")).toBe("sued");
    expect(aldiRegion("7822")).toBe("sued");
    expect(aldiRegion("254")).toBe("nord");
  });
  it("knows nothing for fewer than three digits or no postcode", () => {
    for (const zip of [undefined, "", "78", "ab"]) expect(aldiRegion(zip)).toBe("unsure");
  });
  it("keeps the generated list well-formed: 326 prefixes, group totals that add up", () => {
    let prefixes = 0;
    for (const [two, [total, thirds]] of Object.entries(ALDI_NORD_STORES)) {
      expect(two).toMatch(/^\d{2}$/);
      expect(thirds).toMatch(/^\d{10}$/);
      const counts = [...thirds].map(Number);
      prefixes += counts.filter((n) => n > 0).length;
      // Prefix counts are capped at 9, so they never exceed the group's total.
      expect(counts.reduce((a, n) => a + n, 0)).toBeLessThanOrEqual(total);
      expect(Math.max(...counts)).toBeGreaterThan(0);
    }
    expect(prefixes).toBe(326);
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
  it("offers both where the list is not sure (Fulda, Binz, Lemwerder) and with a town and no postcode", () => {
    for (const zip of [undefined, "", "78", "36037", "18609", "27809"]) {
      const r = splitByAldiRegion(ALL, zip);
      expect(ids(r.offered)).toEqual(["aldi-nord", "aldi-sued", "penny"]);
      expect(r.hidden).toEqual([]);
    }
  });
  it("never hides another chain", () => {
    expect(ids(splitByAldiRegion([penny], "78224").offered)).toEqual(["penny"]);
  });
});
