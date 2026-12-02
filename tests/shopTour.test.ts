import { describe, expect, it } from "vitest";
import { ROAD_FACTOR } from "../src/geoRoute";
import { haversineKm } from "../src/geo";
import type { ShopStore } from "../src/shopPlan";
import { tourCost, tourOf, type Tour } from "../src/shopTour";

const home = { lat: 51, lng: 7 };
/** A point `km` north of home (one degree of latitude is about 111.2 km). */
const north = (km: number, east = 0) => ({ lat: 51 + km / 111.195, lng: 7 + east });
const store = (id: string, at?: { lat: number; lng: number }, km?: number): ShopStore => ({
  id,
  name: id,
  ...(at ? { at } : {}),
  ...(km !== undefined ? { km } : {}),
});
const ctx = (stores: ShopStore[]) => ({ home, stores, cache: new Map<string, Tour>() });

describe("tourOf", () => {
  it("is the round trip from home: out and back over a single store", () => {
    const c = ctx([store("a", north(10))]);
    const t = tourOf(c, [0]);
    expect(t.order).toEqual([0]);
    expect(t.km).toBeCloseTo(20, 1);
    expect(t.legs).toHaveLength(2);
  });
  it("visits the stores in the shortest order", () => {
    // b is on the way to c: home, b (5 km), c (10 km) beats home, c, b
    const c = ctx([store("c", north(10)), store("b", north(5)), store("a", north(1, 0.6))]);
    const t = tourOf(c, [0, 1]);
    expect(t.order).toEqual([1, 0]);
    expect(t.km).toBeCloseTo(20, 1);
  });
  it("is the same tour whatever order the set is given in, and it is computed once", () => {
    const c = ctx([store("a", north(3)), store("b", north(4, 0.1)), store("c", north(2, -0.1))]);
    const first = tourOf(c, [2, 0, 1]);
    expect(tourOf(c, [0, 1, 2])).toBe(first);
    expect(c.cache.size).toBe(1);
  });
  it("leaves out a store that has no position: it is not on the route", () => {
    const c = ctx([store("a", north(10)), store("far")]);
    const t = tourOf(c, [0, 1]);
    expect(t.order).toEqual([0]);
    expect(t.km).toBeCloseTo(20, 1);
  });
  it("is empty without any position", () => {
    expect(tourOf(ctx([store("x")]), [0])).toEqual({ order: [], legs: [], km: 0 });
  });
  it("brute-forces five stops exactly (the plan search checks one more than the setting's maximum of four)", () => {
    const pts = [north(8, 0.1), north(2, -0.1), north(6), north(4, 0.1), north(9, -0.1)].map((p, i) =>
      store(`s${i}`, p),
    );
    const t = tourOf(ctx(pts), [0, 1, 2, 3, 4]);
    expect(t.order).toHaveLength(5);
    // no other order is shorter
    const len = (o: number[]) => {
      const p = [home, ...o.map((i) => pts[i].at!), home];
      return p.slice(1).reduce((s, q, i) => s + haversineKm(p[i], q), 0);
    };
    const best = len(t.order);
    for (const o of [
      [0, 1, 2, 3, 4],
      [1, 3, 2, 0, 4],
      [4, 0, 2, 3, 1],
      [1, 3, 2, 4, 0],
    ])
      expect(best).toBeLessThanOrEqual(len(o) + 1e-9);
  });
});

describe("tourCost", () => {
  it("is the tour on the road (straight km times the road factor) times the cost per km", () => {
    const c = ctx([store("a", north(10))]);
    expect(ROAD_FACTOR).toBe(1.3);
    expect(tourCost(c, [0], { perKm: 0.3 })).toBeCloseTo(20 * 1.3 * 0.3, 1);
  });
  it("adds the hand distance of a store that is not on the route, there and back; a store without any distance adds nothing", () => {
    const c = ctx([store("a", north(10)), store("hand", undefined, 4), store("none")]);
    expect(tourCost(c, [0, 1, 2], { perKm: 0.5 })).toBeCloseTo((20 * 1.3 + 8) * 0.5, 1);
  });
  it("ignores the hand distance of a store that has a position", () => {
    const c = ctx([store("a", north(10), 99)]);
    expect(tourCost(c, [0], { perKm: 1 })).toBeCloseTo(26, 0);
  });
});
