import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHOP_SETTINGS,
  cheapestPerStore,
  isoDay,
  priceOld,
  priceUsable,
  resolveSettings,
  sameBrand,
} from "../src/shopPrices";
import type { ShopPrice } from "../src/shopPrices";

const p = (extra: Partial<ShopPrice> = {}): ShopPrice => ({ item: "milch", store: "a", price: 1, ...extra });
const TODAY = "2026-12-01";

describe("settings", () => {
  it("has the ADR 0012 defaults", () => {
    expect(DEFAULT_SHOP_SETTINGS).toEqual({
      maxStores: 3,
      perStoreCost: 2,
      perKm: 0.3,
      brand: "any",
      includeAppOnly: true,
      oldAfterDays: 90,
    });
    expect(resolveSettings()).toEqual(DEFAULT_SHOP_SETTINGS);
  });
  it("falls back for invalid values and clamps the store count", () => {
    expect(resolveSettings({ maxStores: 99, perKm: Number.NaN, perStoreCost: -1 })).toMatchObject({
      maxStores: 3,
      perKm: 0.3,
      perStoreCost: 2,
    });
    expect(resolveSettings({ maxStores: 5.7, brand: "same", includeAppOnly: false })).toMatchObject({
      maxStores: 5,
      brand: "same",
      includeAppOnly: false,
    });
  });
});

describe("dates", () => {
  it("reads only real ISO days", () => {
    expect(isoDay("2026-12-01")).not.toBeNull();
    expect(isoDay("2026-02-30")).toBeNull();
    expect(isoDay("01.12.2026")).toBeNull();
    expect(isoDay(undefined)).toBeNull();
  });
  it("counts an offer only within from..until, both days included", () => {
    const o = p({ from: "2026-12-01", until: "2026-12-07" });
    expect(priceUsable(o, "2026-11-30")).toBe(false);
    expect(priceUsable(o, "2026-12-01")).toBe(true);
    expect(priceUsable(o, "2026-12-07")).toBe(true);
    expect(priceUsable(o, "2026-12-08")).toBe(false);
  });
  it("lets an offer with one side open count on that side", () => {
    expect(priceUsable(p({ until: "2026-12-07" }), "2026-01-01")).toBe(true);
    expect(priceUsable(p({ from: "2026-12-05" }), "2027-06-01")).toBe(true);
  });
  it("never expires a regular price and drops an offer with an unreadable date", () => {
    expect(priceUsable(p({ seen: "2020-01-01" }), "2030-01-01")).toBe(true);
    expect(priceUsable(p({ until: "soon" }), TODAY)).toBe(false);
    expect(priceUsable(p({ until: "2026-12-07" }), "today")).toBe(false);
  });
  it("marks a regular price old after the given days, never an offer", () => {
    expect(priceOld(p({ seen: "2026-09-02" }), TODAY, 90)).toBe(false); // exactly 90 days
    expect(priceOld(p({ seen: "2026-09-01" }), TODAY, 90)).toBe(true);
    expect(priceOld(p({ seen: "2026-09-01" }), TODAY, 200)).toBe(false);
    expect(priceOld(p({ seen: "2020-01-01", until: "2026-12-31" }), TODAY, 90)).toBe(false);
    expect(priceOld(p(), TODAY, 90)).toBe(false);
  });
});

describe("cheapestPerStore", () => {
  const s = resolveSettings();
  it("takes the cheapest usable price per store", () => {
    const m = cheapestPerStore(
      { key: "milch" },
      [p({ price: 1.5 }), p({ price: 1.1, until: "2026-11-01" }), p({ price: 1.2 }), p({ store: "b", price: 3 })],
      s,
      TODAY,
    );
    expect(m.get("a")?.price).toBe(1.2);
    expect(m.get("b")?.price).toBe(3);
  });
  it("skips app-only prices when asked to", () => {
    const prices = [p({ price: 1, appOnly: true }), p({ price: 2 })];
    expect(cheapestPerStore({ key: "milch" }, prices, s, TODAY).get("a")?.price).toBe(1);
    expect(
      cheapestPerStore({ key: "milch" }, prices, resolveSettings({ includeAppOnly: false }), TODAY).get("a")?.price,
    ).toBe(2);
  });
  it("with brand same only takes the same brand", () => {
    const prices = [p({ price: 1, brand: "Ja!" }), p({ price: 2, brand: "Milbona" }), p({ price: 0.5 })];
    const same = resolveSettings({ brand: "same" });
    expect(cheapestPerStore({ key: "milch", brand: "milbona" }, prices, same, TODAY).get("a")?.price).toBe(2);
    expect(cheapestPerStore({ key: "milch" }, prices, same, TODAY).get("a")?.price).toBe(0.5);
    expect(cheapestPerStore({ key: "milch", brand: "Milbona" }, prices, s, TODAY).get("a")?.price).toBe(0.5);
  });
  it("ignores invalid prices and other items", () => {
    const prices = [p({ price: Number.NaN }), p({ price: -1 }), p({ item: "brot", price: 0.1 })];
    expect(cheapestPerStore({ key: "milch" }, prices, s, TODAY).size).toBe(0);
  });
  it("compares brand words, not punctuation", () => {
    expect(sameBrand("Ja!", "ja")).toBe(true);
    expect(sameBrand("Ja!", "Ja! Natürlich")).toBe(false);
    expect(sameBrand("", "")).toBe(false);
  });
});
