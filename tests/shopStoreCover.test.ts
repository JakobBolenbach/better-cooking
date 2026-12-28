// How many of the stores the user uses have prices for the list right now, and why the others do not (#719). Self-written data.
import { describe, expect, it } from "vitest";
import { storeCover, type CoverInput } from "../src/shopStoreCover";
import { planShopping } from "../src/shopPlan";
import type { ShopStore } from "../src/shopPlanTypes";
import type { PriceRow } from "../src/shopPrices";
import { formatCatalog } from "../src/priceCatalogWrite";

const TODAY = "2026-12-14";
const store = (name: string, extra: Partial<ShopStore> = {}): ShopStore => ({ id: name.toLowerCase(), name, ...extra });
const row = (s: string, extra: Partial<PriceRow> = {}): PriceRow => ({
  item: "milch",
  store: s,
  price: 1,
  amount: "1",
  ...extra,
});
const cover = (stores: ShopStore[], extra: Partial<CoverInput> = {}) =>
  storeCover({ stores, prices: [], catalogs: {}, fetched: {}, priced: [], offerOnly: [], today: TODAY, ...extra });

describe("storeCover", () => {
  it("counts the stores that price the list, with no reason when all do", () => {
    const c = cover([store("A"), store("B")], { priced: ["a", "b"] });
    expect(c).toEqual({ total: 2, priced: 2, without: [] });
  });

  it("says offers ended when a store only has prices of the past", () => {
    const ended = row("a", { from: "2026-12-01", until: "2026-12-06" });
    expect(cover([store("A")], { prices: [ended] }).without).toEqual([{ why: "ended", names: ["A"] }]);
  });

  it("says nothing fetched for a chain without a note, nothing entered for a hand store", () => {
    const c = cover([store("Penny", { chain: "penny" }), store("Markt")]);
    expect(c.without).toEqual([
      { why: "notFetched", names: ["Penny"] },
      { why: "noPrices", names: ["Markt"] },
    ]);
  });

  it("names a drinks store that has current prices but nothing for the list", () => {
    const current = [row("fristo", { item: "cola" }), row("penny", { item: "cola" })];
    const c = cover([store("Fristo", { chain: "fristo" }), store("Penny", { chain: "penny", fullRange: true })], {
      prices: current,
    });
    expect(c.without).toEqual([
      { why: "drinks", names: ["Fristo"] },
      { why: "noMatch", names: ["Penny"] },
    ]);
  });

  it("knows offers without a comparison price and a damaged note", () => {
    const c = cover([store("A"), store("Penny", { chain: "penny" })], {
      offerOnly: ["a"],
      fetched: { penny: { state: "damaged" } },
    });
    expect(c.without).toEqual([
      { why: "offersOnly", names: ["A"] },
      { why: "damaged", names: ["Penny"] },
    ]);
  });

  it("groups stores of the same reason", () => {
    expect(cover([store("A"), store("B")]).without).toEqual([{ why: "noPrices", names: ["A", "B"] }]);
  });

  it("reads the offers of a chain's note", () => {
    const note = (until: string) =>
      formatCatalog(
        {
          header: {
            chain: "penny",
            fetched: "2026-12-01T10:00",
            week: { from: "2026-12-01", until },
            sources: [],
            misses: [],
          },
          offers: [
            {
              product: "Cola",
              id: "1",
              brand: "",
              price: 1,
              amount: "1 l",
              unitPrice: "",
              from: "2026-12-01",
              until,
            },
          ],
          regular: [],
        },
        "Penny",
        "en",
      );
    const penny = [store("Penny", { chain: "penny", fullRange: true })];
    expect(cover(penny, { catalogs: { penny: note("2026-12-06") } }).without[0].why).toBe("ended");
    expect(cover(penny, { catalogs: { penny: note("2026-12-20") } }).without[0].why).toBe("noMatch");
  });
});

describe("the planner says which stores price the list", () => {
  it("lists the priced stores apart from a store chosen by hand without a price", () => {
    const stores = [store("A"), store("B")];
    const r = planShopping([{ key: "milch", name: "Milch", pin: "B" }], stores, [row("a")], {
      today: TODAY,
      mode: "atMost",
    });
    expect(r.priced).toEqual(["a"]);
    expect(r.offerOnly).toEqual([]);
  });
});
