// A later fetch never removes a price an earlier fetch found (issue #670, ADR 0012 "Storage" and "Errors"): rows of the regular part are only
// replaced by a newer row with the same Id, never by the absence of a row. Self-written products, no real market.
import { describe, expect, it } from "vitest";
import { chainOf } from "../src/chains";
import type { ChainOutcome, ChainStatus, FetchedProduct, Market } from "../src/chains/types";
import { mergeRun, type ChainRun } from "../src/fetchMerge";
import { parseCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const rewe = chainOf("rewe")!;
const market: Market = { chain: "rewe", id: "4300101", label: "REWE Markt Musterweg" };

const product = (id: string, title: string, price: number, pack = "250g"): FetchedProduct => ({
  id,
  title,
  price,
  sizeText: pack,
  kind: "regular",
});
const part = (over: Partial<ChainOutcome>): ChainOutcome => ({ status: "ok", products: [], urls: [], ...over });
const runOn = (day: string, regular: ChainOutcome, wanted: string[] = []): ChainRun => ({
  chain: rewe,
  market,
  today: day,
  stamp: `${day}T10:00`,
  regular,
  wanted: wanted.map((key) => ({ key, name: key })),
});
/** The note after a run on top of the note before it, as the service writes it. */
const apply = (before: string, run: ChainRun): string => formatCatalog(mergeRun(before, run).catalog, "REWE", "en");
const rowsOf = (text: string) => {
  const read = parseCatalog(text);
  if (!read.ok) throw new Error(read.problem);
  return new Map(read.catalog.regular.map((r) => [r.id, r]));
};

const FIRST = [product("1001", "Butter mild", 2.19), product("1002", "Butter gesalzen", 2.29)];
const SECOND = [product("2001", "Butter Bio", 2.49), product("2002", "Butter Sauerrahm", 2.39)];

describe("rows of an earlier fetch stay in the note", () => {
  const start = apply("", runOn("2026-12-08", part({ products: FIRST }), ["butter"]));

  it("when a later fetch finds other products for the same item", () => {
    const next = apply(start, runOn("2026-12-10", part({ products: SECOND }), ["butter"]));
    const rows = rowsOf(next);
    expect([...rows.keys()].sort()).toEqual(["r-1001", "r-1002", "r-2001", "r-2002"]);
    expect(rows.get("r-1001")).toMatchObject({ price: 2.19, seen: "2026-12-08" });
    expect(rows.get("r-2001")).toMatchObject({ price: 2.49, seen: "2026-12-10" });
  });

  it("when a later fetch finds nothing for the item (a miss) or only a part (cut, unreadable answers)", () => {
    const miss = apply(start, runOn("2026-12-10", part({ misses: ["butter"] }), ["butter"]));
    expect([...rowsOf(miss).keys()].sort()).toEqual(["r-1001", "r-1002"]);
    const cut = apply(
      start,
      runOn("2026-12-10", part({ status: "partial", products: [SECOND[0]], asked: [] }), ["butter"]),
    );
    expect([...rowsOf(cut).keys()].sort()).toEqual(["r-1001", "r-1002", "r-2001"]);
  });

  it.each<ChainStatus>(["blocked", "changed", "error", "offline"])("when a later fetch ends as %s", (status) => {
    const next = apply(start, runOn("2026-12-10", part({ status, products: SECOND }), ["butter"]));
    expect([...rowsOf(next).keys()].sort()).toEqual(["r-1001", "r-1002"]);
  });

  it("when a market of the same chain is fetched later (the regular rows stay)", () => {
    const other = {
      ...runOn("2026-12-10", part({ products: SECOND }), ["butter"]),
      market: { ...market, id: "4300102", label: "Anderer Markt" },
    };
    expect([...rowsOf(apply(start, other)).keys()].sort()).toEqual(["r-1001", "r-1002", "r-2001", "r-2002"]);
  });

  it("until they are older than 180 days, and only then", () => {
    const keep = apply(start, runOn("2027-06-06", part({ products: SECOND }), ["butter"]));
    expect(rowsOf(keep).has("r-1001")).toBe(true);
    const drop = apply(start, runOn("2027-06-07", part({ products: SECOND }), ["butter"]));
    expect(rowsOf(drop).has("r-1001")).toBe(false);
  });

  it("and a row is replaced only by a newer row of the same product", () => {
    const next = apply(
      start,
      runOn("2026-12-10", part({ products: [product("1001", "Butter mild", 2.09)] }), ["butter"]),
    );
    const rows = rowsOf(next);
    expect(rows.get("r-1001")).toMatchObject({ price: 2.09, seen: "2026-12-10" });
    expect(rows.get("r-1002")).toMatchObject({ price: 2.29, seen: "2026-12-08" });
  });
});
