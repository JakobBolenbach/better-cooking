import { describe, expect, it } from "vitest";
import { keptState } from "../src/fetchMerge";
import type { OfferRow, PriceCatalog } from "../src/priceCatalog";

const offer = (from: string, until: string): OfferRow => ({
  product: "Butter",
  brand: "",
  price: 1.49,
  amount: "250 g",
  unitPrice: "",
  from,
  until,
  id: `o-${from}`,
});
const catalog = (offers: OfferRow[]): PriceCatalog => ({
  header: { chain: "aldi-sued", week: { from: "2026-12-21", until: "2026-12-26" }, sources: [], misses: [] },
  offers,
  regular: [],
});

describe("what a failed run says about the offers it kept (#717)", () => {
  const week = catalog([offer("2026-12-21", "2026-12-26")]);
  it("they are kept on their last day", () => {
    expect(keptState(true, true, week, "2026-12-26")).toEqual({});
  });
  it("they have ended the day after, also on a Sunday", () => {
    expect(keptState(true, true, week, "2026-12-27")).toEqual({ expired: true });
  });
  it("they have ended on that Sunday also when next week's preview is in the note", () => {
    const both = catalog([offer("2026-12-21", "2026-12-26"), offer("2026-12-28", "2027-01-02")]);
    expect(keptState(true, true, both, "2026-12-27")).toEqual({ expired: true });
    expect(keptState(true, true, both, "2026-12-28")).toEqual({});
  });
  it("app offers do not count while app prices are off", () => {
    const app = { ...offer("2026-12-21", "2027-01-02"), price: undefined, appPrice: 0.99 };
    const mixed = catalog([offer("2026-12-21", "2026-12-26"), app]);
    expect(keptState(true, true, mixed, "2026-12-27")).toEqual({});
    expect(keptState(true, true, mixed, "2026-12-27", false)).toEqual({ expired: true });
  });
  it("offers that start on a coming day have not ended", () => {
    expect(keptState(true, true, catalog([offer("2026-12-28", "2027-01-02")]), "2026-12-27")).toEqual({});
  });
});
