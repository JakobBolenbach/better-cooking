// The reason line of a row without position (#633): which line, from what the search fills (parity with buildOutcome and mergeStops) and what it recorded.
import { describe, expect, it } from "vitest";
import { stopReason } from "../src/stopReason";
import { searchFill } from "../src/radiusOwn";
import { buildOutcome } from "../src/radiusSearch";
import { mergeStops } from "../src/stopsMerge";
import { foundRegionsFor, notFoundFor, recordRegions, recordSearch, searchesFor, searchKey } from "../src/searchState";
import { chainIdOf, type Stop, type StopUse } from "../src/stops";
import { trIn } from "../src/i18n";
import { stopGroups } from "../src/nearView";
import type { ChainId, Market } from "../src/chains/types";
import { HOME } from "./radiusFixtures";

const s = (
  chainId: string | undefined,
  id?: string,
  use: StopUse = "yes",
  lat?: number,
  address = "Dorfstraße 1, 50999 Entenhausen",
) => ({
  chainId,
  use,
  address,
  ...(id ? { id } : {}),
  ...(lat !== undefined ? { lat } : {}),
});

describe("stopReason (#633)", () => {
  it("says nothing for a row with a position, a row switched off, or a row without a chain", () => {
    expect(stopReason(s("kaufland", "DE1234", "yes", 51))).toBeUndefined();
    expect(stopReason(s("kaufland", "DE1234", "no"))).toBeUndefined();
    expect(stopReason(s("rewe", "123456", "no"))).toBeUndefined();
    expect(stopReason(s(undefined))).toBeUndefined();
  });

  it("a row on yes without id: a chain that needs a market gets no prices from it (REWE and EDEKA too: the search adds markets with a number), Aldi is meant as a whole", () => {
    expect(stopReason(s("penny"))).toBe("nearReasonNoIdMarket");
    expect(stopReason(s("kaufland"))).toBe("nearReasonNoIdMarket");
    expect(stopReason(s("rewe"))).toBe("nearReasonNoIdMarket");
    expect(stopReason(s("edeka"))).toBe("nearReasonNoIdMarket");
    expect(stopReason(s("aldi-sued"))).toBe("nearReasonWholeChain");
    expect(stopReason(s("kaufland", undefined, "auto"))).toBe("nearReasonNoIdAuto");
    // A chain the plugin does not know: nothing true to say.
    expect(stopReason(s("some-chain"))).toBeUndefined();
  });

  it("a row without id is meant for the whole chain: neutral, no advice to remove it, no promise of the search", () => {
    expect(stopReason(s("aldi-nord"))).toBe("nearReasonWholeChain");
    // A row on auto counts only as yes: that is what helps.
    expect(stopReason(s("aldi-nord", undefined, "auto"))).toBe("nearReasonNoIdAuto");
  });

  it("an id that is no market id of the chain (hand:, osm:) says to enter the store again or remove the row", () => {
    expect(stopReason(s("kaufland", "hand:0123abcd"))).toBe("nearReasonNoPosition");
    expect(stopReason(s("lidl", "osm:node/55"))).toBe("nearReasonNoPosition");
    expect(stopReason(s("lidl", "not an id"))).toBe("nearReasonNoPosition");
  });

  it("REWE and EDEKA with an id are chains of the search now: it fills the row only with a market inside the radius (#645)", () => {
    expect(stopReason(s("rewe", "123456"))).toBe("nearReasonSearchFillsInside");
    expect(stopReason(s("edeka", "123456", "auto"))).toBe("nearReasonSearchFillsInside");
  });

  it("Aldi Süd with an own id: the search adds its stores as rows of their own and does not fill this one", () => {
    expect(stopReason(s("aldi-sued", "abc-12"))).toBe("nearReasonOsmChain");
  });

  it("a chain the search fills: always for yes, only inside the radius for auto and for Globus", () => {
    expect(stopReason(s("kaufland", "DE1234"))).toBe("nearReasonSearchFills");
    expect(stopReason(s("penny", "123456"))).toBe("nearReasonSearchFills");
    expect(stopReason(s("penny", "123456", "auto"))).toBe("nearReasonSearchFillsInside");
    expect(stopReason(s("globus", "abc/muster-markt"))).toBe("nearReasonSearchFillsInside");
  });

  it("not found only for an id the latest search recorded for that chain; the other ids and chains keep the search line", () => {
    const kept = { notFound: { penny: ["123456"] } };
    expect(stopReason(s("penny", "123456"), kept)).toBe("nearReasonNotFound");
    expect(stopReason(s("penny", "123457"), kept)).toBe("nearReasonSearchFills");
    expect(stopReason(s("kaufland", "123456"), kept)).not.toBe("nearReasonNotFound");
    expect(stopReason(s("penny", "123456", "no"), kept)).toBeUndefined();
  });

  it("a chain text that names an object property cannot crash it (the note is user text)", () => {
    const kept = { notFound: { penny: ["123456"] } };
    for (const chain of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(() => stopReason(s(chain, "abc"), kept)).not.toThrow();
      expect(stopReason(s(chain, "abc"), kept)).toBeUndefined();
    }
    const rows =
      "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Constructor | X |  |  | abc | yes |\n";
    for (const it of stopGroups(`## Branches\n\n${rows}`, undefined, 10).flatMap((g) => g.items))
      expect(() => stopReason(it, kept)).not.toThrow();
  });

  it("without a place the lines that promise the search ask for the place first; the others stay", () => {
    expect(stopReason(s("kaufland", "DE1234"), { placeKnown: false })).toBe("nearReasonNeedPlace");
    expect(stopReason(s("penny", "123456", "auto"), { placeKnown: false })).toBe("nearReasonNeedPlaceInside");
    expect(stopReason(s("rewe", "123456"), { placeKnown: false })).toBe("nearReasonNeedPlaceInside");
    expect(stopReason(s("aldi-nord"), { placeKnown: false })).toBe("nearReasonWholeChain");
  });

  it("a Lidl row whose address names no postcode and town is found only inside the radius", () => {
    expect(stopReason(s("lidl", "DE90077"))).toBe("nearReasonSearchFills");
    expect(stopReason(s("lidl", "DE90077", "yes", undefined, "Dorfstraße"))).toBe("nearReasonSearchFillsInside");
    expect(stopReason(s("lidl", "DE90077", "yes", undefined, ""))).toBe("nearReasonSearchFillsInside");
  });

  it("has texts in both languages without a dash as separator, with their variables filled", () => {
    for (const k of [
      "nearReasonWholeChain",
      "nearReasonNoIdAuto",
      "nearReasonNoIdMarket",
      "nearReasonNeedPlace",
      "nearReasonNeedPlaceInside",
      "nearReasonNoPosition",
      "nearReasonOsmChain",
      "nearReasonNotFound",
      "nearReasonSearchFills",
      "nearReasonSearchFillsInside",
    ] as const)
      for (const lang of ["de", "en"] as const) {
        const t = trIn(lang, k, { search: "S" });
        expect(t).not.toBe(k);
        expect(t).not.toMatch(/\{|[–—]/);
      }
  });

  it("the list items carry the id, so the reason can be asked per row", () => {
    const head = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
    const text = `## Branches\n\n${head}| Kaufland | Kaufland Test | Teststr. 1 |  | DE1234 | yes |\n| Rewe | Rewe Test |  |  | 40400 | yes |\n`;
    const items = stopGroups(text, undefined, 10).flatMap((g) => g.items);
    expect(items.map((i) => stopReason(i))).toEqual(["nearReasonSearchFills", "nearReasonSearchFillsInside"]);
  });
});

// The predicate and the search must agree: a row it says the search fills gets filled by buildOutcome and mergeStops, one it does not, stays.
describe("searchFill agrees with buildOutcome and mergeStops (#633)", () => {
  const OWN: [ChainId, string, string][] = [
    ["kaufland", "Kaufland", "DE8801"],
    ["lidl", "Lidl", "DE90077"],
    ["penny", "Penny", "123456"],
    ["aldi-nord", "Aldi Nord", "abc-12"],
    ["fristo", "Fristo", "12/muster-markt"],
    ["globus", "Globus", "abc/muster-markt"],
    ["aldi-sued", "Aldi Süd", "abc-12"],
    ["rewe", "REWE", "4300101"],
    ["edeka", "EDEKA", "300101"],
  ];
  const INSIDE = { lat: 50.95, lon: 6.97 };
  const OUTSIDE = { lat: 51.4, lon: 7.4 };
  const filled = (
    chain: ChainId,
    name: string,
    id: string,
    use: StopUse,
    at: { lat: number; lon: number },
    marketId = id,
  ): boolean => {
    const known: Stop[] = [{ chain: name, chainId: chainIdOf(name), name, address: "", id, use }];
    const market: Market = { chain, id: marketId, label: marketId, zip: "50999", town: "Entenhausen", ...at };
    const o = buildOutcome(HOME, 15, [chain], new Map([[chain, { markets: [market] }]]), known);
    const m = mergeStops([{ stop: known[0], raw: "", nth: 0, index: 1 }], {
      found: o.found,
      fill: o.fill,
      home: HOME,
      radius: 15,
      searched: [],
      written: [],
    });
    return m.rows[0].stop.lat !== undefined;
  };
  for (const [chain, name, id] of OWN)
    for (const use of ["yes", "auto", "no"] as const)
      it(`${name}, ${use}`, () => {
        const fill = searchFill({
          chainId: chain,
          id,
          use,
          lat: undefined,
          address: "Dorfstraße 1, 50999 Entenhausen",
        });
        // Aldi Süd's stores carry `osm:` ids: the market of a search never has the row's own id.
        const marketId = chain === "aldi-sued" ? "osm:node/5" : id;
        // A row switched off is not looked for; a store of the radius list that is near still fills it (the merge reads `found`), so only the far store is asserted.
        if (use !== "no") expect(filled(chain, name, id, use, INSIDE, marketId)).toBe(fill !== "never");
        // Globus reads pins inside the radius only, so a store outside it is never delivered to the merge.
        if (chain !== "globus") expect(filled(chain, name, id, use, OUTSIDE, marketId)).toBe(fill === "always");
      });
  it("a row without an own id or with coordinates is never filled", () => {
    expect(searchFill({ chainId: "kaufland", id: "hand:0123abcd", use: "yes", lat: undefined, address: "" })).toBe(
      "never",
    );
    expect(searchFill({ chainId: "kaufland", id: "DE8801", use: "yes", lat: 50.9, address: "" })).toBe("never");
    expect(searchFill({ chainId: "rewe", id: "123456", use: "yes", lat: undefined, address: "" })).toBe("inside");
    expect(searchFill({ chainId: "edeka", id: "hand:0123abcd", use: "yes", lat: undefined, address: "" })).toBe(
      "never",
    );
  });
});

describe("the not found ids of the search state (#633)", () => {
  const rep = (id: string, status: "found" | "none" | "failed") => ({ id, status, incomplete: false });
  const P = { lat: 50.94, lng: 6.96 };
  it("keeps the ids of the latest search for the place and radius; a later search replaces them, a failed one drops them", () => {
    const first = recordSearch(undefined, P, 15, [rep("penny", "found")], "2026-12-14", {
      penny: ["123456"],
      lidl: [],
    });
    expect(notFoundFor(first, P, 15)).toEqual({ penny: ["123456"] });
    const other = recordSearch(first, P, 15, [rep("kaufland", "found")], "2026-12-14", { kaufland: ["DE8801"] });
    expect(notFoundFor(other, P, 15)).toEqual({ penny: ["123456"], kaufland: ["DE8801"] });
    const again = recordSearch(other, P, 15, [rep("penny", "found")], "2026-12-14", { penny: ["123457"] });
    expect(notFoundFor(again, P, 15).penny).toEqual(["123457"]);
    const cleared = recordSearch(again, P, 15, [rep("penny", "found")], "2026-12-14", { penny: [] });
    expect(notFoundFor(cleared, P, 15).penny).toBeUndefined();
    // At most 50 ids per chain are written.
    const many = Array.from({ length: 80 }, (_, i) => `${100000 + i}`);
    const capped = recordSearch(undefined, P, 15, [rep("penny", "found")], "2026-12-14", { penny: many });
    expect((capped.absent?.penny ?? []).length).toBe(50);
    const failed = recordSearch(other, P, 15, [rep("penny", "failed")], "2026-12-14", {});
    expect(notFoundFor(failed, P, 15)).toEqual({ kaufland: ["DE8801"] });
  });
  it("holds only for the place and radius it was made for, and stays through a record of regions", () => {
    const rec = recordSearch(undefined, P, 15, [rep("penny", "found")], "2026-12-14", { penny: ["123456"] });
    expect(notFoundFor(rec, P, 10)).toEqual({});
    expect(notFoundFor(rec, { lat: 52, lng: 13 }, 15)).toEqual({});
    expect(notFoundFor(recordRegions(rec, P, 15, {}, "2026-12-14"), P, 15)).toEqual({ penny: ["123456"] });
    expect(notFoundFor(recordSearch(rec, { lat: 52, lng: 13 }, 15, [], "2026-12-14"), P, 15)).toEqual({});
    expect(notFoundFor({ at: 1 }, P, 15)).toEqual({});
  });
  it("reads only chain ids, valid ids and lists from the stored value (the file can be edited)", () => {
    const stored = {
      at: searchKey(P, 15),
      day: "2026-12-14",
      chains: { constructor: "none", penny: "none" },
      absent: {
        constructor: ["abc"],
        __proto__: ["abc"],
        penny: ["123456", 7, "not valid!", "x".repeat(80), ...Array.from({ length: 80 }, (_, i) => `${100000 + i}`)],
        kaufland: "DE8801",
        lidl: [],
      },
      regions: { constructor: [{ id: "a", region: "1" }], lidl: [{ id: "DE90001", region: "901" }] },
    };
    const got = notFoundFor(stored, P, 15);
    expect(Object.keys(got)).toEqual(["penny"]);
    expect(got.penny.length).toBe(50);
    expect(got.penny[0]).toBe("123456");
    expect(got.penny).not.toContain("not valid!");
    expect(Object.keys(searchesFor(stored, P, 15))).toEqual(["penny"]);
    expect(Object.keys(foundRegionsFor(stored, P, 15))).toEqual(["lidl"]);
  });
});
