// The route, the Google Maps link and the reference lines of the plan view (#337, ADR 0012 D7 and D9). Self-written data (invented stops around an invented place).
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { routeLink, type RouteView } from "../src/shopPlanRoute";
import { nothingPriced, planView } from "../src/shopPlanView";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const STORES = (rows: string[], prices: string[], extra = "") =>
  `---\nplace: 50667 Musterstadt\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n${extra}\n## Branches\n\n${HEAD}${rows.join("\n")}\n\n## Prices\n\n${PRICE}${prices.join("\n")}\n`;
const price = (store: string, item: string, p: string, amount: string) =>
  `| ${store} | ${item} | | ${p} | ${amount} | | | 2026-12-01 | manual |`;
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n";
const TODAY = "2026-12-02";
const view = (stores: string, list = LIST, catalogs: Record<string, string> = {}) => {
  const input = planInput(list, stores, { catalogs, today: TODAY });
  const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 2, perKm: 0.3 }, storeCount: 2 };
  return { input, v: planView(runPlan(input, req), input, req)! };
};

const ROWS = [
  "| Penny | Penny Nord | Weg 1, 50667 Musterstadt | 51.00000, 6.96000 | 100001 | auto |",
  "| Kaufland | Kaufland Ost | Allee 2, 50668 Musterstadt | 50.94000, 7.06000 | DE1234 | auto |",
];
// Each store is much cheaper for one item, so the plan with both is cheaper than either alone (ADR 0016, P4 of 07.12.2026: an item only one store prices
// counts at that price in every plan, so a second store must save money to be offered).
const PRICES = [
  price("Penny", "Milch", "1,00", "1 l"),
  price("Penny", "Mehl", "9,00", "1 kg"),
  price("Kaufland", "Mehl", "0,80", "1 kg"),
  price("Kaufland", "Milch", "9,00", "1 l"),
];

describe("the route in the view", () => {
  const { v } = view(STORES(ROWS, PRICES));
  it("lists the stores in route order with numbers, the stop and the leg", () => {
    expect(v.stores.map((s) => [s.n, s.name, s.stop?.name])).toEqual([
      [1, "Penny", "Penny Nord"],
      [2, "Kaufland", "Kaufland Ost"],
    ]);
    expect(Object.keys(v.stores[0].leg ?? {}).sort()).toEqual(["km", "max", "min"]);
  });
  it("gives the road length of the legs as the straight line times 1.3, and the minutes as a range", () => {
    const route = v.route!;
    // Penny is 0.06 degrees north: about 6.7 km straight, 8.7 km on the road
    expect(route.stops[0].leg.km).toBeCloseTo(6.67 * 1.3, 0);
    expect(route.stops[0].leg.max).toBeGreaterThan(route.stops[0].leg.min);
    const sum = route.stops.reduce((t, s) => t + s.leg.km, 0) + route.back.km;
    expect(sum).toBeCloseTo(route.total.km, 0);
  });
  it("carries the stops for the map in route order, and the points for the link", () => {
    expect(v.route!.map.route).toEqual(["penny", "kaufland"]);
    expect(v.route!.map.stops[0]).toMatchObject({ chain: "Penny", name: "Penny Nord", used: true, lat: 51, lng: 6.96 });
    expect(v.route!.points[0].address).toBe("Weg 1, 50667 Musterstadt");
  });
  it("counts travel by the tour in the total", () => {
    expect(v.travelCost).toBeGreaterThan(0);
    expect(v.total).toBeCloseTo(v.priceSum + v.travelCost + v.storeCost, 2);
  });
  it("has no route without a place", () => {
    const { v: none } = view(STORES(ROWS, PRICES).replace(/---\n[\s\S]*?---\n/, ""));
    expect(none.route).toBeNull();
  });
});

describe("a store that is not on the route", () => {
  const rows = [...ROWS, "| Lidl | Lidl Alt | | | 777 | ja |"];
  // Lidl alone would win (P4: milk and flour count at their prices elsewhere): dear milk and flour at Lidl make the 2-store plan with it the one shown.
  const { v } = view(
    STORES(rows, [
      ...PRICES,
      price("Lidl", "Kaviar", "9,99", "1"),
      price("Lidl", "Milch", "9,00", "1 l"),
      price("Lidl", "Mehl", "9,00", "1 kg"),
      price("Penny", "Kaviar", "30,00", "1"),
      price("Kaufland", "Kaviar", "30,00", "1"),
    ]),
  );
  it("is named, has no number and no leg", () => {
    expect(v.route?.offRoute).toEqual(["Lidl"]);
    const lidl = v.stores.find((s) => s.name === "Lidl");
    expect(lidl).toMatchObject({ offRoute: true });
    expect(lidl?.n).toBeUndefined();
  });
});

describe("the Google Maps link", () => {
  const route = (view(STORES(ROWS, PRICES)).v.route as RouteView) ?? null;
  it("leaves the origin out on a phone and takes the place text on a computer", () => {
    const phone = routeLink(route, true)!;
    expect(phone.url).not.toContain("origin=");
    expect(phone.url).toContain("destination=");
    expect(decodeURIComponent(phone.url)).toContain("destination=Allee 2, 50668 Musterstadt");
    expect(phone.used).toBe(2);
    expect(phone.dropped).toBe(0);
    const desktop = routeLink(route, false)!;
    expect(decodeURIComponent(desktop.url)).toContain("origin=50667 Musterstadt");
    expect(desktop.url).toContain("travelmode=driving");
  });
  it("carries the first stops in route order and says how many were left out (a phone takes four)", () => {
    const many: RouteView = {
      ...route,
      points: Array.from({ length: 5 }, (_, i) => ({ address: `Weg ${i + 1}, Stadt`, lat: 50 + i / 10, lng: 7 })),
    };
    const l = routeLink(many, true)!;
    expect(l.used).toBe(4);
    expect(l.total).toBe(5);
    expect(l.dropped).toBe(1);
    expect(decodeURIComponent(l.url)).not.toContain("Weg 5");
  });
});

const reg = (product: string, p: number, amount: string): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price: p,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: product,
  page: "",
});
const aldiNord = formatCatalog(
  {
    header: { chain: "aldi-nord", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [] },
    offers: [],
    regular: [reg("Weizenmehl", 0.89, "1 kg"), reg("Vollmilch", 1.15, "1 l")],
  },
  "Aldi Nord",
  "en",
);

describe("reference prices in the view", () => {
  const stores = STORES(ROWS, [price("Penny", "Milch", "1,00", "1 l")]);
  const { v } = view(stores, LIST, { "aldi-nord": aldiNord });
  it("prices the items that no chain of the plan prices, from the regular prices of Aldi Nord", () => {
    expect(v.reference?.items).toHaveLength(1);
    expect(v.reference?.items[0]).toMatchObject({ chain: "Aldi Nord", line: { price: 0.89 } });
    expect(v.reference?.items.map((r) => r.line.price).reduce((t, p) => t + p, 0)).toBeCloseTo(0.89, 2);
  });
  it("keeps the plan's total free of them", () => {
    expect(v.priceSum).toBe(1);
  });
  it("lists only the items without any price as not in the plan", () => {
    expect(v.missing.map((m) => m.name)).toEqual(["Kaviar"]);
  });
  it("shows nothing as reference when no chain note exists, and the item stays missing", () => {
    const { v: plain } = view(stores);
    expect(plain.reference).toBeNull();
    expect(plain.missing.map((m) => m.name)).toEqual(["Mehl", "Kaviar"]);
  });
  it("is not empty when only reference prices exist", () => {
    const { v: onlyRef } = view(STORES(ROWS, []), LIST, { "aldi-nord": aldiNord });
    expect(nothingPriced(onlyRef)).toBe(false);
    expect(onlyRef.reference?.items).toHaveLength(2);
  });
});
