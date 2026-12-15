// REWE and EDEKA under "Chains to search" (#645): which chains start ticked, when a tick asks first, and what is kept about the confirmation.
import { describe, expect, it } from "vitest";
import { holdsWithoutAsking, needsConfirm, OWN_NOTES, startTicked, storedOwn, withOwn } from "../src/nearOwn";
import { RADIUS_CHAINS } from "../src/chains";
import { trIn } from "../src/i18n";

const ALL = RADIUS_CHAINS.map((c) => c.id);
const WITHOUT = ALL.filter((id) => id !== "rewe" && id !== "edeka");

describe("which chains start ticked", () => {
  it("a user who never used REWE or EDEKA starts without them", () => {
    expect(startTicked([], [])).toEqual(WITHOUT);
    expect(startTicked([], ["penny", "kaufland"])).toEqual(WITHOUT);
  });
  it("a user with a row of the chain, or who confirmed it before, keeps it ticked, each chain on its own", () => {
    expect(startTicked([], ["rewe"])).toEqual([...WITHOUT, "rewe"]);
    expect(startTicked(["edeka"], [])).toEqual([...WITHOUT, "edeka"]);
    expect(startTicked(["edeka", "rewe"], [undefined])).toEqual(ALL);
  });
});

describe("a tick on a chain with a note", () => {
  it("asks first unless the chain is confirmed or has a row; chains without a note never ask", () => {
    expect(holdsWithoutAsking("rewe", [], [])).toBe(false);
    expect(holdsWithoutAsking("edeka", ["rewe"], ["penny"])).toBe(false);
    expect(holdsWithoutAsking("rewe", ["rewe"], [])).toBe(true);
    expect(holdsWithoutAsking("edeka", [], ["edeka"])).toBe(true);
    expect(holdsWithoutAsking("penny", [], [])).toBe(true);
    expect([needsConfirm("rewe"), needsConfirm("edeka"), needsConfirm("lidl")]).toEqual([true, true, false]);
  });
  it("has a note in both languages for each, without a dash as separator", () => {
    for (const key of Object.values(OWN_NOTES))
      for (const lang of ["de", "en"] as const) {
        const t = trIn(lang, key, {});
        expect(t).not.toBe(key);
        expect(t).not.toMatch(/[–—]/);
      }
  });
});

describe("what is kept on the device", () => {
  it("reads only a list of the chains with a note; anything else is none", () => {
    expect(storedOwn(["rewe", "edeka"])).toEqual(["edeka", "rewe"]);
    expect(storedOwn(["rewe", "penny", 5, null, "nope"])).toEqual(["rewe"]);
    for (const bad of [undefined, null, "rewe", 3, {}, true]) expect(storedOwn(bad)).toEqual([]);
  });
  it("adds a chain once, and only one that has a note", () => {
    expect(withOwn([], "rewe")).toEqual(["rewe"]);
    expect(withOwn(["rewe"], "rewe")).toEqual(["rewe"]);
    expect(withOwn(["rewe"], "edeka")).toEqual(["edeka", "rewe"]);
    expect(withOwn(["rewe"], "penny")).toEqual(["rewe"]);
  });
});
