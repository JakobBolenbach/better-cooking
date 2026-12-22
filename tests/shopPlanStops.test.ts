// The stops of a plan are chosen together for the shortest tour (#611, ADR 0012 D8): the plan of several chains goes to the stops that make one trip, not each
// chain to its own nearest stop. Through the planner (planInput, runPlan) and the tour (src/shopTour.ts).
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { routeLink, routeView } from "../src/shopPlanRoute";
import type { ShopStore } from "../src/shopPlan";
import { tourOf, type Tour } from "../src/shopTour";
import { haversineKm } from "../src/geo";
import { routeOrder } from "../src/geoRoute";
import { MIN_EVALUATIONS, PLAN_EVALUATIONS } from "../src/shopStopChoice";

const TODAY = "2026-12-14";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const front = "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 30\n---\n";
const note = (rows: string[]) =>
  `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n\n## Prices\n\n${PRICE}\n`;
const reg = (product: string, price: number, amount = "1 l"): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-13",
  kind: "regular",
  id: product,
  page: "",
});
const cat = (chain: string, name: string, regular: PriceCatalog["regular"], market?: string): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        fetched: "2026-12-13T10:00",
        week: { from: "2026-12-14", until: "2026-12-20" },
        sources: [],
        misses: [],
        ...(market ? { market } : {}),
      },
      offers: [],
      regular,
    },
    name,
    "en",
  );
const row = (chain: string, name: string, lat: number, lng: number, id: string, use = "auto") =>
  `| ${chain} | ${name} | x | ${lat.toFixed(5)}, ${lng.toFixed(5)} | ${id} | ${use} |`;
/** Home is 50.94, 6.96: town A is 13 km north, town B 13 km south (one degree of latitude is 111.2 km). */
const HOME = { lat: 50.94, lng: 6.96 };
const at = (lat: number, lng: number) => ({ lat, lng });
const A = 50.94 + 13 / 111.2;
const B = 50.94 - 13 / 111.2;
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 250 g Butter\n";
const LIST3 = `${LIST}- [ ] 10 Eier\n`;
// Kaufland sells the milk cheaper, REWE the butter, Lidl nothing cheap: two stores is the best plan.
const catalogs = (market: Record<string, string> = {}) => ({
  kaufland: cat(
    "kaufland",
    "Kaufland",
    [reg("Milch", 0.8), reg("Butter", 2.2, "250 g"), reg("Eier", 3, "10 Stück")],
    market.kaufland,
  ),
  rewe: cat(
    "rewe",
    "REWE",
    [reg("Milch", 1.3), reg("Butter", 1.4, "250 g"), reg("Eier", 3.1, "10 Stück")],
    market.rewe,
  ),
  lidl: cat("lidl", "Lidl", [reg("Milch", 1.2), reg("Butter", 2, "250 g"), reg("Eier", 1.6, "10 Stück")], market.lidl),
});
const REQ = { today: TODAY, mode: "atMost" as const, settings: { maxStores: 3 } };
const run = (rows: string[], market: Record<string, string> = {}, list = LIST) => {
  const input = planInput(list, note(rows), { catalogs: catalogs(market), today: TODAY });
  const result = runPlan(input, REQ);
  return { input, result };
};
const stopsOf = (p: { stores: { id: string; name: string; stop?: { name: string } }[] } | null) =>
  p?.stores.map((s) => `${s.name}:${s.stop?.name}`).sort();
// The real case: town A has a Kaufland (nearer than in B) and a Lidl, town B a Kaufland and two REWE.
const TOWNS = [
  row("Kaufland", "Kaufland A", A - 0.002, 6.96, "DE1001"),
  row("Lidl", "Lidl A", A, 6.96, "DE10001"),
  row("Kaufland", "Kaufland B", B, 6.96, "DE1002"),
  row("REWE", "REWE B1", B - 0.003, 6.96, "1000001"),
  row("REWE", "REWE B2", B - 0.004, 6.97, "1000002"),
];

describe("the stops of a plan are chosen together", () => {
  it("takes both stores in the same town (Kaufland B and REWE B), not the nearest Kaufland of the other one", () => {
    const { result } = run(TOWNS);
    const two = result.byStoreCount[1];
    expect(two?.stores.map((s) => s.name).sort()).toEqual(["Kaufland", "REWE"]);
    expect(stopsOf(two)).toEqual(["Kaufland:Kaufland B", "REWE:REWE B1"]);
    expect(two?.route?.km).toBeLessThan(2 * 13 * 1.05 + 1);
  });
  it.each([0, 0.3])(
    "puts both chains in the same town at a cost per km of %s (the shortest tour breaks the tie of the prices)",
    (perKm) => {
      const input = planInput(LIST, note(TOWNS), { catalogs: catalogs(), today: TODAY });
      const result = runPlan(input, { ...REQ, settings: { maxStores: 3, perKm } });
      const two = result.byStoreCount[1];
      expect(stopsOf(two)).toEqual(["Kaufland:Kaufland B", "REWE:REWE B1"]);
      expect(two?.travelCost).toBeCloseTo((two?.route?.km ?? 0) * 1.3 * perKm, 2);
    },
  );
  it("puts both chains in one town when each is nearer in a different town, deterministically at an exact tie", () => {
    // Kaufland is nearer in A (12 km, B 14 km), REWE nearer in B (12 km, A 14 km): both in A and both in B are 26 km, an exact tie of the tours
    const near = 12 / 111.2;
    const far = 14 / 111.2;
    const cross = (kauflandFirst: boolean) => {
      const rows = [
        row("Kaufland", "Kaufland A", 50.94 + near, 6.96, "DE1001"),
        row("Kaufland", "Kaufland B", 50.94 - far, 6.96, "DE1002"),
        row("REWE", "REWE A", 50.94 + far, 6.96, "1000001"),
        row("REWE", "REWE B", 50.94 - near, 6.96, "1000002"),
      ];
      return kauflandFirst ? rows : [rows[2], rows[3], rows[0], rows[1]];
    };
    for (const first of [true, false]) {
      const { result } = run(cross(first));
      const names = stopsOf(result.byStoreCount[1]) ?? [];
      const towns = names.map((n) => n.slice(-1));
      expect(towns[0], names.join()).toBe(towns[1]);
      expect(stopsOf(run(cross(first)).result.byStoreCount[1])).toEqual(names);
    }
  });
  it("keeps the nearest stop for a plan of one chain", () => {
    const { result } = run(TOWNS, {}, "# List\n\n- [ ] 1 l Milch\n");
    expect(result.byStoreCount[0]?.stores[0].stop?.name).toBe("Kaufland A");
  });
  it("gives the plan of every store count its own stops, each the shortest tour over its chains", () => {
    const { result } = run(TOWNS, {}, LIST3);
    const sites: Record<string, { lat: number; lng: number }[]> = {
      Kaufland: [at(A - 0.002, 6.96), at(B, 6.96)],
      Lidl: [at(A, 6.96)],
      REWE: [at(B - 0.003, 6.96), at(B - 0.004, 6.97)],
    };
    const shortest = (names: string[]): number => {
      let best = Infinity;
      const walk = (k: number, picked: { lat: number; lng: number }[]): void => {
        if (k === names.length) best = Math.min(best, routeOrder(HOME, picked, true).km);
        else for (const p of sites[names[k]]) walk(k + 1, [...picked, p]);
      };
      walk(0, []);
      return best;
    };
    const counts = result.byStoreCount.map((p) => p?.stores.length ?? 0);
    expect(counts).toEqual([1, 2, 3]);
    for (const p of result.byStoreCount) {
      expect(p?.route?.km).toBeCloseTo(shortest(p?.stores.map((s) => s.name) ?? []), 2);
    }
    // the one-chain plan goes to its nearest stop
    const one = result.byStoreCount[0]?.stores[0];
    const nearest = sites[one?.name ?? ""].map((q) => haversineKm(HOME, q)).sort((x, y) => x - y)[0];
    expect(haversineKm(HOME, one?.stop?.at as { lat: number; lng: number })).toBeCloseTo(nearest, 2);
  });
  it("follows the chosen stop in the route list, the map, the link and the price market line", () => {
    const { input } = run(TOWNS, { kaufland: "DE1001", rewe: "1000002" });
    const req = { ...REQ, storeCount: 2 };
    const result = runPlan(input, req);
    const two = result.byStoreCount[1];
    const view = planView(result, input, req);
    const route = routeView(two as NonNullable<typeof two>, input.home, input.homeText, []);
    expect(route?.stops.map((s) => s.name).sort()).toEqual(["Kaufland B", "REWE B1"]);
    expect(route?.map.stops.map((s) => s.name).sort()).toEqual(["Kaufland B", "REWE B1"]);
    expect(route?.points).toHaveLength(2);
    expect(route && routeLink(route, false)?.url).toContain("google");
    const byName = Object.fromEntries((view?.stores ?? []).map((s) => [s.name, s]));
    // Kaufland B is not the price market (k-a), so the line names the market of the prices; REWE B1 is not r-b2 either
    expect(byName.Kaufland.stop?.name).toBe("Kaufland B");
    expect(byName.Kaufland.priceMarket).toBe("Kaufland A");
    expect(byName.REWE.priceMarket).toBe("REWE B2");
  });
  it("takes the price market at a tie of the tour", () => {
    // two REWE the same distance away: the one that is the price market wins, whichever comes first in the table
    const rows = [
      row("Kaufland", "Kaufland B", B, 6.96, "DE1002"),
      row("REWE", "REWE B1", B, 6.9605, "1000011"),
      row("REWE", "REWE B2", B, 6.9595, "1000012"),
    ];
    const { result } = run(rows, { rewe: "1000012" });
    expect(stopsOf(result.byStoreCount[1])).toEqual(["Kaufland:Kaufland B", "REWE:REWE B2"]);
    const none = run(rows);
    expect(stopsOf(none.result.byStoreCount[1])).toEqual(["Kaufland:Kaufland B", "REWE:REWE B1"]);
  });
  it("keeps the price market line of a chain with a single stop in a set with a chain that has a choice", () => {
    const rows = [
      row("Kaufland", "Kaufland A", A, 6.96, "DE1001"),
      row("Kaufland", "Kaufland B", B, 6.96, "DE1002"),
      row("REWE", "REWE B1", B - 0.003, 6.96, "1000001"),
    ];
    const { result } = run(rows, { rewe: "1000099", kaufland: "DE1001" });
    const two = result.byStoreCount[1];
    const by = Object.fromEntries((two?.stores ?? []).map((s) => [s.name, s]));
    expect(by.REWE.stop?.name).toBe("REWE B1");
    expect(by.REWE.priceMarket).toBe("another REWE branch");
    expect(by.Kaufland.stop?.name).toBe("Kaufland B");
    expect(by.Kaufland.priceMarket).toBe("Kaufland A");
  });
  it("leaves a chain whose stops have no position off the route and takes its first stop", () => {
    const rows = [
      row("Kaufland", "Kaufland A", A, 6.96, "DE1001"),
      row("Kaufland", "Kaufland B", B, 6.96, "DE1002"),
      "| REWE | REWE ohne | x |  | 1000010 | yes |",
      "| REWE | REWE zwei | x |  | 1000019 | yes |",
    ];
    const { result } = run(rows);
    const two = result.byStoreCount[1];
    expect(two?.stores.find((s) => s.name === "REWE")?.stop).toBeUndefined();
    expect(two?.route?.order).toEqual(["kaufland"]);
    expect(stopsOf(two)?.[0]).toBe("Kaufland:Kaufland A");
  });
});

describe("the planner with 3 chains of 4 stops", () => {
  it("stays fast", () => {
    const ids = {
      Kaufland: (n: number) => `DE${1100 + n}`,
      Lidl: (n: number) => `DE${11100 + n}`,
      REWE: (n: number) => `${1100100 + n}`,
    };
    const rows = (["Kaufland", "Lidl", "REWE"] as const).flatMap((chain, c) =>
      [0, 1, 2, 3].map((n) => row(chain, `${chain} ${n}`, A - 0.02 * n, 6.9 + 0.04 * c + 0.01 * n, ids[chain](n))),
    );
    const input = planInput(LIST3, note(rows), { catalogs: catalogs(), today: TODAY });
    const t0 = performance.now();
    const result = runPlan(input, { ...REQ, settings: { maxStores: 3 } });
    expect(performance.now() - t0).toBeLessThan(10000); // a loose upper bound for slow runners
    expect(result.byStoreCount[2]?.stores).toHaveLength(3);
  });
});

describe("tourOf with stops to choose", () => {
  it("bounds the work for many chosen stores with many stops (mode chosen, and the detour hints that drop one store each)", () => {
    const rnd = (i: number) => (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1;
    const many = (c: number): ShopStore => {
      const stops = Array.from({ length: 25 }, (_, n) => ({
        at: { lat: 51 + (rnd(c * 100 + n) - 0.5) * 0.5, lng: 7 + (rnd(c * 100 + n + 50) - 0.5) * 0.5 },
        stop: { name: `s${c}-${n}` },
      }));
      return { id: `c${c}`, name: `c${c}`, at: stops[0].at, stop: stops[0].stop, stops };
    };
    const stores = Array.from({ length: 12 }, (_, c) => many(c));
    // With the budget of a plan run, as planShopping builds it: the work is bounded by evaluations, not by the clock.
    const budget = { left: PLAN_EVALUATIONS };
    const c = { home: { lat: 51, lng: 7 }, stores, cache: new Map<string, Tour>(), budget };
    const all = stores.map((_, i) => i);
    const t0 = performance.now();
    tourOf(c, all);
    for (const drop of all)
      tourOf(
        c,
        all.filter((i) => i !== drop),
      );
    // Each set gets at most the rest of the budget, at least MIN_EVALUATIONS, plus one round of bound checks (12 chains × 25 stops).
    expect(PLAN_EVALUATIONS - budget.left).toBeLessThanOrEqual(PLAN_EVALUATIONS + 13 * (MIN_EVALUATIONS + 12 * 25));
    expect(performance.now() - t0).toBeLessThan(10000); // a loose upper bound for slow runners; the count above is the real check
    expect(tourOf(c, all).picks?.size).toBe(12);
  });
  it("gives a store with one stop its price market in a set that chooses", () => {
    const stores: ShopStore[] = [
      { id: "a", name: "a", at: at(5), stop: { name: "a1" }, stops: [choice("a1", at(5)), choice("a2", at(6, 0.1))] },
      { id: "b", name: "b", at: at(5), stop: { name: "b1" }, priceMarket: "Market X" },
    ];
    const t = tourOf({ home, stores, cache: new Map<string, Tour>() }, [0, 1]);
    expect(t.picks?.get(1)?.priceMarket).toBe("Market X");
  });
  const home = { lat: 51, lng: 7 };
  const at = (km: number, east = 0) => ({ lat: 51 + km / 111.195, lng: 7 + east });
  const choice = (name: string, p: { lat: number; lng: number }, market = false) => ({
    at: p,
    stop: { name },
    ...(market ? { market: true as const } : {}),
  });
  const chain = (id: string, stops: ReturnType<typeof choice>[]): ShopStore => ({
    id,
    name: id,
    at: stops[0].at,
    stop: stops[0].stop,
    stops,
  });
  it("picks the combination with the shortest tour and caches it by the set", () => {
    const stores = [
      chain("a", [choice("a-near-west", at(10, -0.2)), choice("a-east", at(20, 0.2))]),
      chain("b", [choice("b-east", at(21, 0.2))]),
    ];
    const c = { home, stores, cache: new Map<string, Tour>() };
    const t = tourOf(c, [0, 1]);
    expect(t.picks?.get(0)?.stop.name).toBe("a-east");
    expect(tourOf(c, [1, 0])).toBe(t);
    expect(c.cache.size).toBe(1);
  });
  it("stays fast for 3 chains with 4 stops each", () => {
    const four = (id: string, base: number) =>
      chain(
        id,
        [0, 1, 2, 3].map((n) => choice(`${id}${n}`, at(base + n, n * 0.05 - 0.1))),
      );
    const stores = [four("a", 8), four("b", 9), four("c", 10), four("d", 11)];
    const c = { home, stores, cache: new Map<string, Tour>() };
    const t0 = performance.now();
    tourOf(c, [0, 1, 2]);
    const three = performance.now() - t0;
    tourOf(c, [0, 1, 2, 3]);
    expect(three).toBeLessThan(1000); // loose upper bounds for slow runners
    expect(performance.now() - t0).toBeLessThan(10000);
  });
});
