import { describe, expect, it } from "vitest";
import { stopReason } from "../src/stopReason";
import { trIn } from "../src/i18n";
import { stopGroups } from "../src/nearView";

describe("stopReason (#633)", () => {
  it("says nothing for a row with a position", () => {
    expect(stopReason({ chainId: "kaufland", id: "DE1234", lat: 51 })).toBeUndefined();
  });

  it("a row without id, or with an id that is no market id of its chain, has no position and says what helps", () => {
    expect(stopReason({ chainId: "kaufland" })).toBe("nearReasonNoPosition");
    expect(stopReason({})).toBe("nearReasonNoPosition");
    expect(stopReason({ chainId: "lidl", id: "not an id" })).toBe("nearReasonNoPosition");
    expect(stopReason({ chainId: "kaufland", id: "hand:0123abcd" })).toBe("nearReasonNoPosition");
  });

  it("a valid id of a chain the search places: the search fills it in", () => {
    expect(stopReason({ chainId: "kaufland", id: "DE1234" })).toBe("nearReasonSearchFills");
    expect(stopReason({ chainId: "lidl", id: "DE12345" })).toBe("nearReasonSearchFills");
    for (const [c, id] of [
      ["penny", "123456"],
      ["aldi-nord", "abc-12"],
      ["fristo", "12/muster-markt"],
      ["globus", "abc/muster-markt"],
      ["aldi-sued", "abc-12"],
    ] as const)
      expect(stopReason({ chainId: c, id })).toBe("nearReasonSearchFills");
  });

  it("a chain the search cannot place gives no position", () => {
    for (const c of ["rewe", "edeka"]) expect(stopReason({ chainId: c, id: "123456" })).toBe("nearReasonNoSource");
  });

  it("after a search that read the chain completely and found no store, the id was not found; other answers change nothing", () => {
    const row = { chainId: "penny", id: "123456" };
    expect(stopReason(row, { penny: "none" })).toBe("nearReasonNotFound");
    expect(stopReason(row, { penny: "failed" })).toBe("nearReasonSearchFills");
    expect(stopReason(row, { kaufland: "none" })).toBe("nearReasonSearchFills");
    expect(stopReason({ chainId: "rewe", id: "123456" }, { rewe: "none" })).toBe("nearReasonNoSource");
    expect(stopReason({ chainId: "penny" }, { penny: "none" })).toBe("nearReasonNoPosition");
  });

  it("a row switched off says nothing: the user chose it and the search skips it", () => {
    expect(stopReason({ chainId: "kaufland", id: "DE1234", use: "no" })).toBeUndefined();
    expect(stopReason({ chainId: "rewe", id: "123456", use: "no" })).toBeUndefined();
    expect(stopReason({ use: "no" })).toBeUndefined();
    expect(stopReason({ chainId: "kaufland", id: "DE1234", use: "auto" })).toBe("nearReasonSearchFills");
  });

  it("has texts in both languages without a dash as separator", () => {
    for (const k of [
      "nearReasonNoPosition",
      "nearReasonSearchFills",
      "nearReasonNoSource",
      "nearReasonNotFound",
    ] as const) {
      for (const t of [trIn("de", k, { search: "S" }), trIn("en", k, { search: "S" })]) {
        expect(t).not.toBe(k);
        expect(t).not.toMatch(/\{/);
        expect(t).not.toMatch(/[–—]/);
      }
    }
  });

  it("the list items carry the id, so the reason can be asked per row", () => {
    const head = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
    const text = `## Branches\n\n${head}| Kaufland | Kaufland Test | Teststr. 1 |  | DE1234 | yes |\n| Rewe | Rewe Test |  |  | 40400 | yes |\n`;
    const items = stopGroups(text, undefined, 10).flatMap((g) => g.items);
    expect(items.map((i) => [i.id, i.notOnRoute])).toEqual([
      ["DE1234", true],
      ["40400", true],
    ]);
    expect(items.map((i) => stopReason(i))).toEqual(["nearReasonSearchFills", "nearReasonNoSource"]);
  });
});
