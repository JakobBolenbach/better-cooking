import { describe, expect, it } from "vitest";
import { marketRank, MAX_MARKETS_PER_CHAIN, searchMarkets } from "../src/marketSearch";
import type { Market } from "../src/chains/types";

const m = (id: string, zip: string | undefined, town: string | undefined, label = `Penny ${id}`): Market => ({
  chain: "penny",
  id,
  label,
  ...(zip ? { zip } : {}),
  ...(town ? { town } : {}),
});

const LIST: Market[] = [
  m("a", "50668", "Köln", "Penny B-Straße"),
  m("b", "50668", "Köln", "Penny A-Straße"),
  m("c", "50667", "Köln"),
  m("d", "50999", "Köln-Rodenkirchen"),
  m("e", "50321", "Brühl"),
  m("f", "51105", "Köln"),
  m("g", "50100", "Elsdorf"),
  m("h", "80331", "München"),
  m("i", undefined, undefined),
];

describe("marketRank", () => {
  it("ranks same postcode, same town, same first 3 digits, same first 2 digits", () => {
    expect(marketRank(LIST[0], { zip: "50668" })).toBe(0);
    expect(marketRank(LIST[5], { zip: "50668", town: "Köln" })).toBe(1);
    expect(marketRank(LIST[2], { zip: "50668" })).toBe(2);
    expect(marketRank(LIST[4], { zip: "50668" })).toBe(3);
    expect(marketRank(LIST[7], { zip: "50668" })).toBeUndefined();
    expect(marketRank(LIST[8], { zip: "50668", town: "Köln" })).toBeUndefined();
  });

  it("folds case, accents and punctuation of the town", () => {
    expect(marketRank(m("x", "50667", "Köln"), { town: "koeln" })).toBe(1);
    expect(marketRank(m("x", "50667", "Köln"), { town: " KÖLN. " })).toBe(1);
    expect(marketRank(m("x", "50667", "Frankfurt (Main)"), { town: "frankfurt main" })).toBe(1);
  });

  it("takes a postcode typed in part as the same postcode for the markets that start with it", () => {
    expect(marketRank(LIST[0], { zip: "506" })).toBe(0);
    expect(marketRank(LIST[4], { zip: "506" })).toBeUndefined();
    expect(marketRank(LIST[0], { zip: "5" })).toBeUndefined();
    expect(marketRank(LIST[0], { zip: "50 668" })).toBe(0);
    expect(marketRank(LIST[0], { zip: "abc" })).toBeUndefined();
  });
});

describe("searchMarkets", () => {
  it("sorts by rank, then by label", () => {
    const found = searchMarkets(LIST, { zip: "50668", town: "Köln" }).map((x) => x.id);
    expect(found).toEqual(["b", "a", "c", "f", "d", "e", "g"]);
  });

  it("finds by town alone", () => {
    expect(searchMarkets(LIST, { town: "Köln" }).map((x) => x.id)).toEqual(["b", "a", "c", "f"]);
  });

  it("gives at most 10 per chain by default, or the number asked for", () => {
    const many = Array.from({ length: 30 }, (_, i) => m(`m${String(i).padStart(2, "0")}`, "50668", "Köln"));
    expect(searchMarkets(many, { zip: "50668" })).toHaveLength(MAX_MARKETS_PER_CHAIN);
    expect(MAX_MARKETS_PER_CHAIN).toBe(10);
    expect(searchMarkets(many, { zip: "50668" }, 3)).toHaveLength(3);
    expect(searchMarkets(many, { zip: "50668" }, 0)).toEqual([]);
  });

  it("gives none for an empty query, and does not change the list", () => {
    const copy = [...LIST];
    expect(searchMarkets(LIST, {})).toEqual([]);
    expect(searchMarkets(LIST, { zip: "", town: "  " })).toEqual([]);
    expect(LIST).toEqual(copy);
  });
});
