// The tour of a set of stores (issue #337, ADR 0012 D7, D8): from the place to every store of the set that has a position and back home, in the
// shortest order (every permutation, src/geoRoute.ts), straight-line km; the road is estimated as straight km times 1.3. Stores without a position are
// "not on the route": they cost the per-store cost and no km (a hand `- Distance:` of such a store still feeds its cost). The tour of a set is computed
// once (a cache by the set, with the stops chosen together for it by src/shopStopChoice.ts, #611). Pure. Tested in tests/shopTour.test.ts.

import { cents } from "./money";
import type { LatLng } from "./geo";
import { ROAD_FACTOR, routeOrder } from "./geoRoute";
import { chooseStops, MAX_EVALUATIONS, MIN_EVALUATIONS } from "./shopStopChoice";
import type { ShopSettings } from "./shopPrices";
import type { ShopStore, StopChoice } from "./shopPlanTypes";

export interface Tour {
  /** Indices into the candidate stores that are on the route, in visiting order. */
  order: number[];
  /** Straight-line km of each leg, the last one back home. */
  legs: number[];
  /** Straight-line km of the round trip. */
  km: number;
  /** The stop chosen for each store of the set that offered a choice (index into the candidates); absent: every store goes to its own stop. */
  picks?: Map<number, StopChoice>;
}

/** The evaluations left for the whole plan run, and whether the stop choice of some set ended at its cap (its tour is then the best found, not proven the shortest). */
export interface TourBudget {
  left: number;
  capped?: boolean;
}

/** What the tour of a set needs: the place, the candidates and the cache. */
export interface TourContext {
  home: LatLng;
  stores: readonly ShopStore[];
  cache: Map<string, Tour>;
  /** Evaluations left for the whole plan run (src/shopStopChoice.ts): every set takes what it uses; a set that finds it spent still gets `MIN_EVALUATIONS`. */
  budget?: TourBudget;
}

const EMPTY: Tour = { order: [], legs: [], km: 0 };

/** A round trip is as long driven backwards: of the two the one that starts at the nearer store is shown (the first leg is the shorter one). */
function nearFirst(t: Tour): Tour {
  const last = t.legs[t.legs.length - 1];
  return last < t.legs[0] - 1e-9 ? { order: [...t.order].reverse(), legs: [...t.legs].reverse(), km: t.km } : t;
}

type Point = { lat: number; lng: number; i: number };

/** The choices of a placed store: its stops, or the one stop it has (with the price market of its chain, so a mixed set keeps the line). */
const choicesOf = (st: ShopStore): StopChoice[] =>
  st.stops?.length
    ? st.stops
    : st.at
      ? [
          {
            at: st.at,
            stop: st.stop ?? { name: st.name },
            ...(st.stopId ? { id: st.stopId } : {}),
            ...(st.priceMarket ? { priceMarket: st.priceMarket } : {}),
          },
        ]
      : [];

/** The stops of a set chosen together (src/shopStopChoice.ts), as the tour with the picks per store. */
function bestCombination(ctx: TourContext, points: Point[]): Tour {
  const cap = ctx.budget ? Math.max(MIN_EVALUATIONS, Math.min(MAX_EVALUATIONS, ctx.budget.left)) : MAX_EVALUATIONS;
  const chosen = chooseStops(
    ctx.home,
    points.map((p) => choicesOf(ctx.stores[p.i])),
    cap,
  );
  if (ctx.budget) {
    ctx.budget.left -= chosen.evaluated;
    if (chosen.capped) ctx.budget.capped = true;
  }
  const { route } = chosen;
  const tour: Tour = { order: route.order.map((p) => points[p.i].i), legs: route.legs, km: route.km };
  return { ...nearFirst(tour), picks: new Map(points.map((p, j) => [p.i, chosen.picks[j]])) };
}

/** The shortest round trip from home over the visited stores that have a position (indices into `ctx.stores`); the stops of several chains are chosen together. */
export function tourOf(ctx: TourContext, visited: readonly number[]): Tour {
  const key = [...visited].sort((a, b) => a - b).join(",");
  const known = ctx.cache.get(key);
  if (known) return known;
  const points = [...visited]
    .sort((a, b) => a - b)
    .flatMap((i) => {
      const at = ctx.stores[i].at;
      return at ? [{ lat: at.lat, lng: at.lng, i }] : [];
    });
  if (points.length >= 2 && points.some((p) => (ctx.stores[p.i].stops?.length ?? 0) > 1)) {
    const tour = bestCombination(ctx, points);
    ctx.cache.set(key, tour);
    return tour;
  }
  const route = points.length ? routeOrder(ctx.home, points, true) : undefined;
  const tour = route ? nearFirst({ order: route.order.map((p) => p.i), legs: route.legs, km: route.km }) : EMPTY;
  ctx.cache.set(key, tour);
  return tour;
}

/** A hand distance counts for a store that is not on the route: there and back. */
const handKm = (st: ShopStore): number =>
  st.at || typeof st.km !== "number" || !Number.isFinite(st.km) || st.km < 0 ? 0 : 2 * st.km;

/** EUR of the way of a set: the tour on the road (straight km times 1.3) and the hand distances of the stores not on the route, times the cost per km. */
export function tourCost(ctx: TourContext, visited: readonly number[], s: Pick<ShopSettings, "perKm">): number {
  const road = tourOf(ctx, visited).km * ROAD_FACTOR;
  const hand = visited.reduce((t, i) => t + handKm(ctx.stores[i]), 0);
  return cents((road + hand) * s.perKm);
}
