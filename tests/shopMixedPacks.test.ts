// Mixed packs (#238): the cheapest combination of pack sizes of one store that covers the need. Self-written prices.
import { describe, expect, it } from "vitest";
import { cheapestCover, MAX_OPTIONS } from "../src/shopMixedPacks";
import { planShopping } from "../src/shopPlan";
import type { PlanInput } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { DEFAULT_SHOP_SETTINGS, usablePrices, type PriceRow } from "../src/shopPrices";

const opt = (price: number, grams: number, need: number, name = `${grams}`) => ({
  name,
  price,
  capacity: grams / need,
});
const shape = (c: ReturnType<typeof cheapestCover<ReturnType<typeof opt>>>) =>
  c && { parts: c.parts.map((p) => `${p.packs}x${p.option.name}`), price: c.price };

describe("cheapestCover", () => {
  it("takes one 500 g pack against two 250 g packs when that is cheaper, and the reverse", () => {
    expect(shape(cheapestCover([opt(2.49, 500, 500), opt(0.99, 250, 500)]))).toEqual({ parts: ["2x250"], price: 1.98 });
    expect(shape(cheapestCover([opt(1.49, 500, 500), opt(0.99, 250, 500)]))).toEqual({ parts: ["1x500"], price: 1.49 });
  });

  it("mixes sizes: 750 g is 500 g + 250 g, not three 250 g packs", () => {
    const c = cheapestCover([opt(0.99, 250, 750), opt(1.49, 500, 750)]);
    expect(shape(c)).toEqual({ parts: ["1x500", "1x250"], price: 2.48 });
  });

  it("buys a bigger pack when the surplus is cheaper than the exact mix", () => {
    // 600 g: 500 + 250 = 2.48, one 1 kg pack at 1.99 covers it
    const c = cheapestCover([opt(0.99, 250, 600), opt(1.49, 500, 600), opt(1.99, 1000, 600)]);
    expect(shape(c)).toEqual({ parts: ["1x1000"], price: 1.99 });
  });

  it("breaks a tie by fewer packs, then by the smaller surplus", () => {
    // 500 g: 2 x 250 g at 1.00 each = 2.00 = one 500 g pack at 2.00: one pack wins
    expect(shape(cheapestCover([opt(1, 250, 500), opt(2, 500, 500)]))?.parts).toEqual(["1x500"]);
    // 400 g: 450 g at 2.00 and 500 g at 2.00 cost the same, the smaller surplus wins
    expect(shape(cheapestCover([opt(2, 500, 400, "500"), opt(2, 450, 400, "450")]))?.parts).toEqual(["1x450"]);
  });

  it("ignores a row that holds less and costs more, keeps the earlier of two equal rows, and gives null without a row", () => {
    const c = cheapestCover([opt(1, 250, 250, "first"), opt(1, 250, 250, "second"), opt(2, 200, 250, "worse")]);
    expect(shape(c)).toEqual({ parts: ["1xfirst"], price: 1 });
    expect(cheapestCover([])).toBeNull();
    expect(cheapestCover([{ price: 1, capacity: 0 }])).toBeNull();
  });

  it("is deterministic and bounded for many rows", () => {
    const rows = Array.from({ length: 40 }, (_, i) => opt(1 + i * 0.37, 100 + i * 37, 5000, `r${i}`));
    const a = shape(cheapestCover(rows));
    expect(a).toEqual(shape(cheapestCover([...rows])));
    expect(a).not.toBeNull();
    expect(MAX_OPTIONS).toBe(24);
  });
});

const row = (amount: string, price: number, extra: Partial<PriceRow> = {}): PriceRow => ({
  item: "puderzucker",
  store: "a",
  price,
  amount,
  ...extra,
});
const need = (grams: number) => ({ key: "puderzucker", name: "Puderzucker", amount: grams, unit: "g" });

describe("usablePrices with mixed packs", () => {
  const s = DEFAULT_SHOP_SETTINGS;
  it("keeps Jakob's example: 500 g against 2 x 250 g at 0.99 and 1 x 500 g at 2.49 is 2 x 250 g, one row", () => {
    const rows = [row("500 g", 2.49), row("250 g", 0.99, { from: "2026-11-30", until: "2026-12-06" })];
    const p = usablePrices(need(500), rows, s, "2026-12-01").get("a");
    expect(p).toMatchObject({ price: 1.98, packs: 2 });
    expect(p?.parts).toBeUndefined();
  });

  it("mixes 750 g: 1 x 500 g at 1.49 + 1 x 250 g at 0.99 is 2.48, cheaper than 3 x 250 g", () => {
    const rows = [row("250 g", 0.99), row("500 g", 1.49)];
    const p = usablePrices(need(750), rows, s, "2026-12-01").get("a");
    expect(p?.price).toBe(2.48);
    expect(p?.parts?.map((x) => [x.row.amount, x.packs, x.price])).toEqual([
      ["500 g", 1, 1.49],
      ["250 g", 1, 0.99],
    ]);
    expect(p?.packs).toBeUndefined();
  });

  it("keeps the single row when it is as cheap, and does not mix loose goods with packs", () => {
    const equal = usablePrices(need(750), [row("250 g", 1), row("750 g", 3)], s, "2026-12-01").get("a");
    expect(equal?.parts).toBeUndefined();
    // the same price: fewer packs win over the earlier row
    expect(equal?.row.amount).toBe("750 g");
    expect(equal?.packs).toBe(1);
    const same = usablePrices(need(750), [row("250 g", 1), row("500 g", 2)], s, "2026-12-01").get("a");
    expect(same?.parts?.map((p) => `${p.packs} x ${p.row.amount}`)).toEqual(["1 x 500 g", "1 x 250 g"]);
    const one = usablePrices(need(250), [row("250 g", 1), row("500 g", 1)], s, "2026-12-01").get("a");
    // one 250 g pack covers it exactly: the smaller surplus wins at the same price
    expect(one?.row.amount).toBe("250 g");
    const loose = usablePrices(need(750), [row("per kg", 1), row("500 g", 1.49), row("250 g", 0.99)], s, "2026-12-01");
    expect(loose.get("a")?.price).toBe(0.75);
    expect(loose.get("a")?.parts).toBeUndefined();
  });

  it("marks a mix as an offer when a part is one", () => {
    const rows = [row("250 g", 0.99, { from: "2026-11-30", until: "2026-12-06" }), row("500 g", 1.49)];
    expect(usablePrices(need(750), rows, s, "2026-12-01").get("a")).toMatchObject({ offer: true });
  });

  it("mixes within one store only", () => {
    const rows = [row("250 g", 0.99, { store: "a" }), row("500 g", 1.49, { store: "b" })];
    const m = usablePrices(need(750), rows, s, "2026-12-01");
    expect(m.get("a")?.parts).toBeUndefined();
    expect(m.get("b")?.parts).toBeUndefined();
  });
});

describe("a mixed line in the plan", () => {
  const rows = [
    row("250 g", 0.99, { product: "Puderzucker klein", brand: "Eigen" }),
    row("500 g", 1.49, { product: "Puderzucker gross" }),
  ];
  const input: PlanInput = {
    items: [need(750)],
    stores: [{ id: "a", name: "Markt A" }],
    prices: rows,
    choices: [],
    fetched: {},
  };
  const req = { today: "2026-12-01", mode: "atMost" as const };

  it("carries the parts with their product, and the line total", () => {
    const r = planShopping(input.items, input.stores, input.prices, req);
    const line = r.best?.stores[0].items[0];
    expect(line).toMatchObject({ price: 2.48, amount: 750, unit: "g" });
    expect(line?.parts?.map((p) => [p.packs, p.pack, p.product, p.price])).toEqual([
      [1, "500 g", "Puderzucker gross", 1.49],
      [1, "250 g", "Puderzucker klein", 0.99],
    ]);
    expect(line?.product).toBeUndefined();
    expect(line?.packs).toBeUndefined();
  });

  it("shows '1 x 500 g + 1 x 250 g' with a choice for every part", () => {
    const view = planView(planShopping(input.items, input.stores, input.prices, req), input, req);
    const l = view?.stores[0].lines[0];
    expect(l?.title).toBe("1 × 500 g + 1 × 250 g Puderzucker");
    expect(l?.need).toBe("750 g");
    expect(l?.parts?.map((p) => p.choice?.product)).toEqual(["Puderzucker gross", "Puderzucker klein"]);
    expect(l?.parts?.[1]).toMatchObject({ brand: "Eigen", count: 1, pack: "250 g", price: 0.99 });
    expect(l?.choice).toBeUndefined();
  });
});
