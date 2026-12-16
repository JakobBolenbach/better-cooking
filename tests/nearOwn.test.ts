// REWE and EDEKA under "Chains to search" (#645, #661): which chains start ticked, the note above the search, and what is kept on the device.
import { describe, expect, it } from "vitest";
import { remembered, searchNote, startTicked, storedOwn, withOwn } from "../src/nearOwn";
import { RADIUS_CHAINS } from "../src/chains";
import { trIn } from "../src/i18n";

const ALL = RADIUS_CHAINS.map((c) => c.id);
const WITHOUT = ALL.filter((id) => id !== "rewe" && id !== "edeka");

describe("which chains start ticked", () => {
  it("REWE and EDEKA start unticked on a device that never ticked them", () => {
    expect(startTicked({})).toEqual(WITHOUT);
  });
  it("only a chain this device left ticked starts ticked; an untick stays", () => {
    expect(startTicked({ rewe: true })).toEqual([...WITHOUT, "rewe"]);
    expect(startTicked({ edeka: true, rewe: false })).toEqual([...WITHOUT, "edeka"]);
    expect(startTicked({ edeka: true, rewe: true })).toEqual(ALL);
    expect(startTicked({ edeka: false, rewe: false })).toEqual(WITHOUT);
  });
});

describe("the note above the search", () => {
  it("is empty while neither REWE nor EDEKA is ticked", () => {
    expect(searchNote([])).toEqual([]);
    expect(searchNote(WITHOUT)).toEqual([]);
  });
  it("has one sentence for REWE, and one more on the terms for EDEKA, combined when both are ticked", () => {
    expect(searchNote(["rewe"])).toEqual(["nearNoteRewe"]);
    expect(searchNote(["edeka"])).toEqual(["nearNoteEdeka", "nearNoteTermsEdeka"]);
    expect(searchNote(["edeka", "rewe", "penny"])).toEqual(["nearNoteBoth", "nearNoteTermsEdeka"]);
  });
  it("names the hosts, says what is sent and says it is the user's own risk for EDEKA, in both languages without a dash", () => {
    const keys = ["nearNoteRewe", "nearNoteEdeka", "nearNoteBoth", "nearNoteTermsEdeka"] as const;
    for (const k of keys)
      for (const lang of ["de", "en"] as const) {
        const t = trIn(lang, k, {});
        expect(t).not.toBe(k);
        expect(t).not.toMatch(/[\u2013\u2014]/);
        expect(t.split(/[.!?]\s/).length).toBeLessThanOrEqual(2);
      }
    expect(trIn("en", "nearNoteRewe")).toContain("rewe.de");
    expect(trIn("de", "nearNoteEdeka")).toContain("edeka.de");
    expect(trIn("en", "nearNoteBoth")).toMatch(/rewe\.de and edeka\.de/);
    expect(trIn("de", "nearNoteTermsEdeka")).toContain("Risiko");
    expect(trIn("en", "nearNoteTermsEdeka")).toContain("own risk");
  });
});

describe("what is kept on the device", () => {
  it("reads only booleans of REWE and EDEKA, from own properties; anything else is an empty state", () => {
    expect(storedOwn({ rewe: true, edeka: false })).toEqual({ rewe: true, edeka: false });
    expect(storedOwn({ rewe: "yes", penny: true, edeka: 1 })).toEqual({});
    expect(storedOwn(Object.create({ rewe: true }))).toEqual({});
    for (const bad of [undefined, null, "rewe", 3, ["rewe"], true]) expect(storedOwn(bad)).toEqual({});
  });
  it("sets one chain, and only REWE or EDEKA", () => {
    expect(withOwn({}, "rewe", true)).toEqual({ rewe: true });
    expect(withOwn({ rewe: true }, "rewe", false)).toEqual({ rewe: false });
    expect(withOwn({ rewe: true }, "edeka", true)).toEqual({ edeka: true, rewe: true });
    expect(withOwn({ rewe: true }, "penny", true)).toEqual({ rewe: true });
    expect([remembered("rewe"), remembered("edeka"), remembered("lidl")]).toEqual([true, true, false]);
  });
});
