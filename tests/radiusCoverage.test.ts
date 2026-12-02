// How many Kaufland stores a set of index towns reaches by name (#325, the open point of ADR 0012 D5).
import { describe, expect, it } from "vitest";
import { parseSitemap } from "../src/chains/kauflandMarkets";
import { kauflandCoverage } from "../src/radiusSearch";
import { sitemap } from "./chains/kauflandFixtures";

const stores = parseSitemap(
  sitemap([
    "koeln-ehrenfeld-9101",
    "koeln-mitte-9105",
    "bergisch-gladbach-9102",
    "leverkusen-9104",
    "hamburg-altona-9103",
    "hamburg-nord-9106",
  ]),
);

describe("kauflandCoverage", () => {
  it("counts the stores that are a candidate of at least one town of the index, once", () => {
    expect(kauflandCoverage(stores, [])).toEqual({ stores: 6, covered: 0 });
    expect(kauflandCoverage(stores, ["Köln"])).toEqual({ stores: 6, covered: 2 });
    expect(kauflandCoverage(stores, ["Köln", "Köln-Ostheim", "Hamburg"])).toEqual({ stores: 6, covered: 4 });
    expect(kauflandCoverage(stores, ["Bergisch Gladbach", "Leverkusen", "Wuppertal"]).covered).toBe(2);
  });
});
