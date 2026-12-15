// REWE and EDEKA under "Chains to search" (#645): which chains start ticked, when a tick asks first, and what is kept on the device.
import { describe, expect, it } from "vitest";
import { holdsWithoutAsking, needsConfirm, OWN_NOTES, OWN_SENT, startTicked, storedOwn, withOwn } from "../src/nearOwn";
import { RADIUS_CHAINS } from "../src/chains";
import { trIn } from "../src/i18n";

const ALL = RADIUS_CHAINS.map((c) => c.id);
const WITHOUT = ALL.filter((id) => id !== "rewe" && id !== "edeka");

describe("which chains start ticked", () => {
  it("REWE and EDEKA start unticked on a device that never confirmed them", () => {
    expect(startTicked({})).toEqual(WITHOUT);
  });
  it("only a chain this device left ticked starts ticked; an untick stays", () => {
    expect(startTicked({ rewe: true })).toEqual([...WITHOUT, "rewe"]);
    expect(startTicked({ edeka: true, rewe: false })).toEqual([...WITHOUT, "edeka"]);
    expect(startTicked({ edeka: true, rewe: true })).toEqual(ALL);
    expect(startTicked({ edeka: false, rewe: false })).toEqual(WITHOUT);
  });
});

describe("a tick on a chain with a note", () => {
  it("asks first unless this device confirmed it (ticked or unticked since); chains without a note never ask", () => {
    expect(holdsWithoutAsking("rewe", {})).toBe(false);
    expect(holdsWithoutAsking("edeka", { rewe: true })).toBe(false);
    expect(holdsWithoutAsking("rewe", { rewe: true })).toBe(true);
    expect(holdsWithoutAsking("rewe", { rewe: false })).toBe(true);
    expect(holdsWithoutAsking("penny", {})).toBe(true);
    expect([needsConfirm("rewe"), needsConfirm("edeka"), needsConfirm("lidl")]).toEqual([true, true, false]);
  });
  it("has a note and a line on what is sent, in both languages, without a dash as separator", () => {
    for (const key of [...Object.values(OWN_NOTES), ...Object.values(OWN_SENT).flat()])
      for (const lang of ["de", "en"] as const) {
        const t = trIn(lang, key, {});
        expect(t).not.toBe(key);
        expect(t).not.toMatch(/[–—]/);
      }
    for (const k of OWN_SENT.rewe!) expect(trIn("en", k)).toContain("www.rewe.de");
    for (const k of OWN_SENT.edeka!) expect(trIn("de", k)).toContain("www.edeka.de");
    expect(OWN_SENT.rewe!.length).toBeLessThanOrEqual(2);
  });
});

describe("what is kept on the device", () => {
  it("reads only booleans of the chains with a note, from own properties; anything else is an empty state", () => {
    expect(storedOwn({ rewe: true, edeka: false })).toEqual({ rewe: true, edeka: false });
    expect(storedOwn({ rewe: "yes", penny: true, edeka: 1 })).toEqual({});
    expect(storedOwn(Object.create({ rewe: true }))).toEqual({});
    for (const bad of [undefined, null, "rewe", 3, ["rewe"], true]) expect(storedOwn(bad)).toEqual({});
  });
  it("sets one chain, and only one that has a note", () => {
    expect(withOwn({}, "rewe", true)).toEqual({ rewe: true });
    expect(withOwn({ rewe: true }, "rewe", false)).toEqual({ rewe: false });
    expect(withOwn({ rewe: true }, "edeka", true)).toEqual({ edeka: true, rewe: true });
    expect(withOwn({ rewe: true }, "penny", true)).toEqual({ rewe: true });
  });
});
