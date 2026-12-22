import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHOP_SETTINGS,
  usablePrices,
  isoDay,
  priceForNeed,
  priceOld,
  priceUsable,
  resolveSettings,
  sameBrand,
} from "../src/shopPrices";
import type { PriceRow } from "../src/shopPrices";

const p = (extra: Partial<PriceRow> = {}): PriceRow => ({ item: "milch", store: "a", price: 1, ...extra });
const TODAY = "2026-12-01";

describe("settings", () => {
  it("has the ADR 0012 defaults", () => {
    expect(DEFAULT_SHOP_SETTINGS).toEqual({
      maxStores: 3,
      perStoreCost: 0,
      minSaving: 3,
      perKm: 0.3,
      brand: "any",
      includeAppOnly: true,
      oldAfterDays: 90,
    });
    expect(resolveSettings()).toEqual(DEFAULT_SHOP_SETTINGS);
  });
  it("falls back for invalid values", () => {
    expect(resolveSettings({ maxStores: -2, perKm: Number.NaN, perStoreCost: -1 })).toMatchObject({
      maxStores: 3,
      perKm: 0.3,
      perStoreCost: 0,
    });
    expect(resolveSettings({ maxStores: 3.7, brand: "same", includeAppOnly: false })).toMatchObject({
      maxStores: 3,
      brand: "same",
      includeAppOnly: false,
    });
  });
  it("keeps a stored maximum as it is, whatever it is: no upper bound (ADR 0012 D7, 21.12.2026)", () => {
    for (const n of [4, 5, 6, 7, 8, 9, 25, 400]) expect(resolveSettings({ maxStores: n }).maxStores).toBe(n);
    expect(resolveSettings({ maxStores: 0 }).maxStores).toBe(3);
    expect(resolveSettings({ maxStores: Infinity }).maxStores).toBe(3);
  });
});

describe("dates", () => {
  it("reads only real ISO days", () => {
    expect(isoDay("2026-12-01")).not.toBeNull();
    expect(isoDay("2026-02-30")).toBeNull();
    expect(isoDay("01.12.2026")).toBe(isoDay("2026-12-01"));
    expect(isoDay("tomorrow")).toBeNull();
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
  it("ages an offer with a start but no end like a regular price, from Seen or else from its start", () => {
    expect(priceOld(p({ from: "2026-01-01", seen: "2026-11-20" }), TODAY, 90)).toBe(false);
    expect(priceOld(p({ from: "2026-01-01", seen: "2026-01-05" }), TODAY, 90)).toBe(true);
    expect(priceOld(p({ from: "2026-01-01" }), TODAY, 90)).toBe(true);
    expect(priceOld(p({ from: "2026-11-01" }), TODAY, 90)).toBe(false);
  });
  it("marks a regular price old after the given days, never an offer", () => {
    expect(priceOld(p({ seen: "2026-09-02" }), TODAY, 90)).toBe(false); // exactly 90 days
    expect(priceOld(p({ seen: "2026-09-01" }), TODAY, 90)).toBe(true);
    expect(priceOld(p({ seen: "2026-09-01" }), TODAY, 200)).toBe(false);
    expect(priceOld(p({ seen: "2020-01-01", until: "2026-12-31" }), TODAY, 90)).toBe(false);
    expect(priceOld(p(), TODAY, 90)).toBe(false);
  });
});

describe("usablePrices", () => {
  const s = resolveSettings();
  it("takes the cheapest usable price per store", () => {
    const m = usablePrices(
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
    expect(usablePrices({ key: "milch" }, prices, s, TODAY).get("a")?.price).toBe(1);
    expect(
      usablePrices({ key: "milch" }, prices, resolveSettings({ includeAppOnly: false }), TODAY).get("a")?.price,
    ).toBe(2);
  });
  it("with brand same only takes the same brand", () => {
    const prices = [p({ price: 1, brand: "Ja!" }), p({ price: 2, brand: "Milbona" }), p({ price: 0.5 })];
    const same = resolveSettings({ brand: "same" });
    expect(usablePrices({ key: "milch", brand: "milbona" }, prices, same, TODAY).get("a")?.price).toBe(2);
    expect(usablePrices({ key: "milch" }, prices, same, TODAY).get("a")?.price).toBe(0.5);
    expect(usablePrices({ key: "milch", brand: "Milbona" }, prices, s, TODAY).get("a")?.price).toBe(0.5);
  });
  it("ignores invalid prices and other items", () => {
    const prices = [p({ price: Number.NaN }), p({ price: -1 }), p({ item: "brot", price: 0.1 })];
    expect(usablePrices({ key: "milch" }, prices, s, TODAY).size).toBe(0);
  });
  it("compares brand words, not punctuation", () => {
    expect(sameBrand("Ja!", "ja")).toBe(true);
    expect(sameBrand("Ja!", "Ja! Natürlich")).toBe(false);
    expect(sameBrand("", "")).toBe(false);
  });
});

describe("prices for the need", () => {
  const s = resolveSettings();
  const need = { key: "mehl", amount: 1.2, unit: "kg" };
  const row = (extra: Partial<PriceRow>): PriceRow => ({ item: "mehl", store: "a", price: 1.29, ...extra });
  it("uses whole packs, loose goods proportionally and a flat price without amount", () => {
    expect(priceForNeed(row({ amount: "1 kg" }), need)).toBe(2.58);
    expect(priceForNeed(row({ amount: "per kg", price: 2 }), need)).toBe(2.4);
    expect(priceForNeed(row({}), need)).toBe(1.29);
    expect(priceForNeed(row({ amount: "500 g" }), { key: "mehl" })).toBe(1.29);
  });
  it("gives no price for a spoon, a mismatch, an unreadable amount or loose goods without amount", () => {
    expect(priceForNeed(row({ amount: "500 g" }), { key: "mehl", amount: 2, unit: "EL" })).toBeNull();
    expect(priceForNeed(row({ amount: "1 l" }), need)).toBeNull();
    expect(priceForNeed(row({ amount: "lots" }), need)).toBeNull();
    expect(priceForNeed(row({ amount: "per kg" }), { key: "mehl" })).toBeNull();
  });
  it("skips a store without usable price in usablePrices and picks the cheapest per need", () => {
    const m = usablePrices(
      need,
      [row({ amount: "1 l" }), row({ amount: "1 kg", price: 3 }), row({ amount: "per kg", price: 2 })],
      s,
      TODAY,
    );
    expect(m.get("a")?.price).toBe(2.4);
  });
});
