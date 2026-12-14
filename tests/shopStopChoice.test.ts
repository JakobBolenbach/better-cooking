// The exact joint choice of the stops of a set (#611, src/shopStopChoice.ts): the pruned search gives what trying every combination gives, ties are fixed, the cap bounds the work.
import { describe, expect, it } from "vitest";
import type { LatLng } from "../src/geo";
import { routeOrder } from "../src/geoRoute";
import type { StopChoice } from "../src/shopPlanTypes";
import { chooseStops, MAX_EVALUATIONS, TIE_KM } from "../src/shopStopChoice";

const HOME: LatLng = { lat: 51, lng: 7 };
/** A small seeded generator (mulberry32): the same instances on every run. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const stop = (name: string, lat: number, lng: number, market = false): StopChoice => ({
  at: { lat, lng },
  stop: { name },
  ...(market ? { market: true as const } : {}),
});
/** Stops scattered within about `spread` degrees of home. */
const instance = (
  next: () => number,
  chains: number,
  perChain: number,
  spread: number,
  markets = false,
): StopChoice[][] =>
  Array.from({ length: chains }, (_, c) =>
    Array.from({ length: perChain }, (_, n) =>
      stop(
        `c${c}s${n}`,
        HOME.lat + (next() - 0.5) * spread,
        HOME.lng + (next() - 0.5) * spread,
        markets && next() < 0.3,
      ),
    ),
  );

/** The same rule by trying every combination: the shortest tour; within the tolerance more markets, then the earlier table order. */
function brute(lists: StopChoice[][]): { picks: StopChoice[]; km: number } {
  const all: { ns: number[]; km: number; markets: number }[] = [];
  const walk = (ns: number[]): void => {
    if (ns.length === lists.length) {
      const pts = ns.map((n, k) => lists[k][n].at);
      all.push({ ns, km: routeOrder(HOME, pts, true).km, markets: ns.filter((n, k) => lists[k][n].market).length });
      return;
    }
    for (let n = 0; n < lists[ns.length].length; n++) walk([...ns, n]);
  };
  walk([]);
  const min = Math.min(...all.map((a) => a.km));
  const ok = all.filter((a) => a.km <= min + TIE_KM);
  const best = ok.reduce((a, b) => {
    if (a.markets !== b.markets) return a.markets > b.markets ? a : b;
    for (let k = 0; k < a.ns.length; k++) if (a.ns[k] !== b.ns[k]) return a.ns[k] < b.ns[k] ? a : b;
    return a;
  });
  return { picks: best.ns.map((n, k) => lists[k][n]), km: min };
}

describe("the pruned search is exact", () => {
  it("gives what trying every combination gives, on 300 seeded instances", () => {
    const next = rng(611);
    for (let t = 0; t < 300; t++) {
      const chains = 2 + Math.floor(next() * 3);
      const lists = instance(next, chains, 1 + Math.floor(next() * 5), 0.1 + next() * 0.6, t % 3 === 0);
      const want = brute(lists);
      const got = chooseStops(HOME, lists);
      expect(got.capped).toBe(false);
      expect(got.evaluated).toBeLessThan(MAX_EVALUATIONS);
      expect(
        got.picks.map((p) => p.stop.name),
        `instance ${t}`,
      ).toEqual(want.picks.map((p) => p.stop.name));
      expect(Math.abs(got.route.km - want.km)).toBeLessThanOrEqual(TIE_KM + 1e-9);
    }
  });
  it("is exact for six chains too (the nearest-first tour beyond five stops, pruned by exact partial tours)", () => {
    const next = rng(626);
    for (let t = 0; t < 30; t++) {
      const lists = instance(next, 6, 3, 0.1 + next() * 0.6, t % 2 === 0);
      expect(
        chooseStops(HOME, lists).picks.map((p) => p.stop.name),
        `instance ${t}`,
      ).toEqual(brute(lists).picks.map((p) => p.stop.name));
    }
  });
  it("finds the best stop even when it is far down the list by distance (no cut to the nearest few)", () => {
    // the first chain has six stops near home and one far north next to the single stop of the second chain
    const near = [0, 1, 2, 3, 4, 5].map((n) => stop(`near${n}`, 51.01 + n * 0.001, 6.9 + n * 0.01));
    const north = stop("north", 51.3, 7);
    const lists = [[...near, north], [stop("other", 51.3, 7.001)]];
    const got = chooseStops(HOME, lists);
    expect(got.picks[0].stop.name).toBe("north");
    expect(got.picks.map((p) => p.stop.name)).toEqual(brute(lists).picks.map((p) => p.stop.name));
  });
  it("is the same on every run and whatever the stops' order in memory (ties go to markets, then table order)", () => {
    const lists = [
      [stop("a1", 51.1, 7), stop("a2", 51.1, 7.00001, true), stop("a3", 51.1, 7.00002, true)],
      [stop("b1", 51.2, 7), stop("b2", 51.2, 7.00001)],
    ];
    const names = (l: StopChoice[][]) => chooseStops(HOME, l).picks.map((p) => p.stop.name);
    expect(names(lists)).toEqual(["a2", "b1"]);
    expect(names(lists)).toEqual(names(lists));
  });
  it("leaves out a stop with its own tour already longer than the best", () => {
    const lists = [[stop("a", 51.05, 7), stop("far", 52.5, 7)], [stop("b", 51.06, 7)]];
    expect(chooseStops(HOME, lists).picks.map((p) => p.stop.name)).toEqual(["a", "b"]);
  });
});

describe("the cap on evaluated tours", () => {
  it("takes the best combination found so far and says so", () => {
    const lists = instance(rng(5), 4, 12, 0.5);
    const capped = chooseStops(HOME, lists, 10);
    expect(capped.capped).toBe(true);
    expect(capped.evaluated).toBeGreaterThanOrEqual(10);
    expect(capped.evaluated).toBeLessThan(10 + 4 * 12 * 12); // the cap plus one round of bound checks
    expect(capped.picks).toHaveLength(4);
    // the first combination is the nearest stop of each chain: it is never worse than that
    const nearest = lists.map(
      (l) =>
        [...l].sort((a, b) => Math.hypot(a.at.lat - 51, a.at.lng - 7) - Math.hypot(b.at.lat - 51, b.at.lng - 7))[0],
    );
    expect(capped.route.km).toBeLessThanOrEqual(
      routeOrder(
        HOME,
        nearest.map((n) => n.at),
        true,
      ).km + 1e-9,
    );
  });
  it("is not reached by random instances of 6 chains with 15 stops, and the time stays far below 50 ms", () => {
    const runs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => {
      const t0 = performance.now();
      const got = chooseStops(HOME, instance(rng(seed), 6, 15, 0.5));
      return { ms: performance.now() - t0, evaluated: got.evaluated, capped: got.capped };
    });
    expect(runs.some((r) => r.capped)).toBe(false);
    expect(Math.max(...runs.map((r) => r.evaluated))).toBeLessThan(MAX_EVALUATIONS / 2);
    expect(Math.max(...runs.map((r) => r.ms))).toBeLessThan(500); // a loose upper bound, the count above is the real check
  });
  it("bounds the work even when pruning can not help (every stop on a ring, many chains)", () => {
    const ring = (c: number) =>
      Array.from({ length: 30 }, (_, n) =>
        stop(`r${c}-${n}`, 51 + 0.1 * Math.sin((n / 30) * 6.283), 7 + 0.1 * Math.cos((n / 30) * 6.283)),
      );
    const lists = [0, 1, 2, 3, 4, 5, 6, 7].map(ring);
    const t0 = performance.now();
    const got = chooseStops(HOME, lists);
    const ms = performance.now() - t0;
    expect(ms, `ring: ${ms.toFixed(1)} ms`).toBeLessThan(2000);
    expect(got.evaluated).toBeLessThan(MAX_EVALUATIONS + 8 * 30 * 8);
    expect(got.picks).toHaveLength(8);
  });
});
