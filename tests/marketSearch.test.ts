import { describe, expect, it } from "vitest";
import { cleanZip, filterMarkets, MAX_MARKETS, townKey } from "../src/marketSearch";

const m = (id: string, zip: string, town: string) => ({ id, zip, town });

describe("townKey", () => {
  it("folds case, umlauts and separators", () => {
    expect(townKey("Frankfurt am Main")).toBe("frankfurt-am-main");
    expect(townKey("Düsseldorf")).toBe("duesseldorf");
    expect(townKey("Ahlen (Westf.)")).toBe("ahlen");
    expect(townKey("Straßburg")).toBe("strassburg");
    expect(townKey(undefined)).toBe("");
  });
});

describe("cleanZip", () => {
  it("accepts five digits only", () => {
    expect(cleanZip(" 59063 ")).toBe("59063");
    expect(cleanZip("5906")).toBe("");
    expect(cleanZip("59063x")).toBe("");
    expect(cleanZip(undefined)).toBe("");
  });
});

describe("filterMarkets", () => {
  const all = [
    m("a", "59555", "Lippstadt"),
    m("b", "59063", "Hamm"),
    m("c", "59065", "Hamm"),
    m("d", "59494", "Soest"),
    m("e", "48143", "Münster"),
    m("f", "59063", "Hamm"),
  ];

  it("ranks the same postcode, then the same town, then three digits, then two digits", () => {
    expect(filterMarkets(all, { zip: "59063", town: "Hamm" }).map((x) => x.id)).toEqual(["b", "f", "c", "a", "d"]);
  });

  it("matches the town without a postcode and the postcode without a town", () => {
    expect(filterMarkets(all, { town: "hamm" }).map((x) => x.id)).toEqual(["b", "c", "f"]);
    expect(filterMarkets(all, { zip: "59065" }).map((x) => x.id)).toEqual(["c", "b", "f", "a", "d"]);
  });

  it("leaves out markets that fit nothing", () => {
    expect(filterMarkets(all, { zip: "59063" }).some((x) => x.id === "e")).toBe(false);
  });

  it("finds nothing for an empty or invalid query", () => {
    expect(filterMarkets(all, {})).toEqual([]);
    expect(filterMarkets(all, { zip: "12", town: "  " })).toEqual([]);
  });

  it("shows at most 10", () => {
    const many = Array.from({ length: 25 }, (_, i) => m(String(i), "59063", "Hamm"));
    expect(filterMarkets(many, { zip: "59063" })).toHaveLength(MAX_MARKETS);
    expect(filterMarkets(many, { zip: "59063" }, 3)).toHaveLength(3);
  });

  it("ignores markets with a bad postcode when comparing digits", () => {
    expect(filterMarkets([m("x", "590", "Elsewhere")], { zip: "59063" })).toEqual([]);
  });
});
