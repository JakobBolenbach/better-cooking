// The stops of a set of stores chosen together for the shortest tour (issue #611, ADR 0012 D8 as amended 14.12.2026). Each chain offers its stops; the result is the
// combination with one stop per chain whose round trip from home is the shortest (straight km, src/geoRoute.ts). Within 10 m of the shortest the combination with more
// price markets (D1) wins, then the first in table order, so the choice is the same on every run. The search is exact: a stop s can only be in a tour no longer than the
// best one found when 2 x d(home, s) is at most that length (triangle inequality), and a partial choice only when its own tour (a lower bound, up to five stops) is; the
// rest is skipped. A hard cap on the evaluated tours keeps the time bounded: at the cap the best combination found so far is taken (`capped`). Pure. Tested in
// tests/shopStopChoice.test.ts.

import { haversineKm, type LatLng } from "./geo";
import { MAX_ROUTE_STOPS, routeOrder, type Route } from "./geoRoute";
import type { StopChoice } from "./shopPlanTypes";

/** Two tours within 10 m are a tie (the tolerance of the stop choice, src/chainCandidates.ts). */
export const TIE_KM = 0.01;
/**
 * Most evaluations for one set: a tour of a choice or a bound check (the tour over a partial choice plus one option) each count one, at 2 to 5 microseconds each, about 40 ms.
 * Random instances of 6 chains with 15 stops each needed 1 to 3 ms; the cap is reachable, for example by many chains whose stops lie on a ring around home.
 */
export const MAX_EVALUATIONS = 8000;

/** Least evaluations a set gets when the budget of the whole plan is spent (src/shopTour.ts): enough for the start solution, so the stops are still chosen sensibly. */
export const MIN_EVALUATIONS = 300;

/** Evaluations for the sets of one plan run together (the sets of the search of src/shopSetSearch.ts, a few hundred in the mode "atMost" with many chains, plus the detour hints): about 120 ms; the sets after it get `MIN_EVALUATIONS` each. */
export const PLAN_EVALUATIONS = 40000;

export interface StopsChosen {
  /** The chosen stop per list, in the order of the lists. */
  picks: StopChoice[];
  /** The tour over them; the stops carry the index of their list in `i`. */
  route: Route<Placed>;
  /** The cap was reached: the combination is the best of those evaluated, not proven shortest. */
  capped: boolean;
  /** The evaluations made (tours and bound checks), at most the cap plus one round of bound checks. */
  evaluated: number;
}

interface Option {
  choice: StopChoice;
  /** Position in the list (table order). */
  n: number;
  /** Straight km from home. */
  d: number;
  /** Position over all lists, for the table of distances. */
  id: number;
}
interface Found {
  km: number;
  markets: number;
  ns: number[];
}

/** The better of two tours within the tolerance: more price markets, then the earlier table order (lexicographic). Transitive, so no drift. */
function before(a: Found, b: Found): boolean {
  if (a.markets !== b.markets) return a.markets > b.markets;
  for (let k = 0; k < a.ns.length; k++) if (a.ns[k] !== b.ns[k]) return a.ns[k] < b.ns[k];
  return false;
}

type Placed = LatLng & { i: number };
/** The shortest round trip (src/geoRoute.ts) over the chosen options; `i` is the position among them. */
const tourOf = (home: LatLng, items: readonly { choice: StopChoice }[]): Route<Placed> =>
  routeOrder(
    home,
    items.map((o, i): Placed => ({ lat: o.choice.at.lat, lng: o.choice.at.lng, i })),
    true,
  );

/** Straight km between the options and home, computed once per pair; the shortest round trip over at most five of them by trying every order with a cut. */
function distances(home: LatLng, flat: readonly Option[]): { tour: (ids: readonly number[]) => number } {
  const pts = [home, ...flat.map((o) => o.choice.at)];
  const memo = new Float64Array(pts.length * pts.length).fill(-1);
  const d = (a: number, b: number): number => {
    const k = a * pts.length + b;
    if (memo[k] < 0) memo[k] = memo[b * pts.length + a] = haversineKm(pts[a], pts[b]);
    return memo[k];
  };
  const tour = (ids: readonly number[]): number => {
    let best = Infinity;
    const used = new Array<boolean>(ids.length).fill(false);
    const go = (at: number, left: number, len: number): void => {
      if (len >= best) return;
      if (left === 0) {
        best = Math.min(best, len + d(at, 0));
        return;
      }
      for (let i = 0; i < ids.length; i++)
        if (!used[i]) {
          used[i] = true;
          go(ids[i] + 1, left - 1, len + d(at, ids[i] + 1));
          used[i] = false;
        }
    };
    go(0, ids.length, 0);
    return best;
  };
  return { tour };
}

/** The state of one search: the options per chain in search order, the combinations within the tolerance of the shortest tour found, the work done. */
class Search {
  readonly options: Option[][];
  readonly ord: number[];
  readonly found: Found[] = [];
  readonly cur: Option[] = [];
  min = Infinity;
  evaluated = 0;
  capped = false;
  private readonly tour: (ids: readonly number[]) => number;

  constructor(
    private readonly home: LatLng,
    lists: readonly (readonly StopChoice[])[],
    private readonly cap: number,
  ) {
    let base = 0;
    const byList = lists.map((l) => {
      const o = l.map((choice, n): Option => ({ choice, n, d: haversineKm(home, choice.at), id: base + n }));
      base += l.length;
      return o.sort((a, b) => a.d - b.d || a.n - b.n);
    });
    this.tour = distances(
      home,
      byList.flat().sort((a, b) => a.id - b.id),
    ).tour;
    // The chain whose nearest stop is farthest goes first: its stops make the partial tours long early, so more is cut. Unless the cap is reached the result does not depend on the search order; under the cap it can, as the best found so far depends on it.
    this.ord = byList.map((_, i) => i).sort((a, b) => byList[b][0].d - byList[a][0].d || a - b);
    this.options = this.ord.map((i) => byList[i]);
  }

  /** Up to five stops the tour is the exact shortest; beyond that it is the nearest-first one of src/geoRoute.ts, which is a real tour and so no shorter than the exact tour over any five of its stops (the bound of the pruning stays valid). */
  private km(): number {
    return this.cur.length <= MAX_ROUTE_STOPS ? this.tour(this.cur.map((o) => o.id)) : tourOf(this.home, this.cur).km;
  }

  private record(len: number): void {
    this.min = Math.min(this.min, len);
    const ns: number[] = [];
    this.cur.forEach((o, k) => (ns[this.ord[k]] = o.n));
    this.found.push({ km: len, markets: this.cur.filter((o) => o.choice.market).length, ns });
  }

  /** A first tour to prune with, which is also the answer if the cap comes at once: the nearest stop of every chain, improved one chain at a time until nothing gets shorter. */
  start(): void {
    this.cur.push(...this.options.map((o) => o[0]));
    let len = this.km();
    this.evaluated++;
    for (let moved = true; moved && this.evaluated < this.cap;) {
      moved = false;
      for (let k = 0; k < this.cur.length; k++)
        for (const o of this.options[k]) {
          if (2 * o.d > len + TIE_KM || this.evaluated >= this.cap) break;
          const keep = this.cur[k];
          this.cur[k] = o;
          this.evaluated++;
          const l = this.km();
          if (l < len - 1e-9) {
            len = l;
            moved = true;
          } else this.cur[k] = keep;
        }
    }
    this.record(len);
  }

  /** The options of the later chains that can still be in a tour no longer than the best: the tour over the chosen ones and the option is a lower bound of every tour with both. */
  private feasible(k: number, later: readonly Option[][]): Option[][] | undefined {
    const chosen = this.cur.slice(0, k + 1).map((c) => c.id);
    const out: Option[][] = [];
    for (const dom of later) {
      const keep = dom.filter((o) => {
        this.evaluated++;
        return this.tour([...chosen, o.id]) <= this.min + TIE_KM;
      });
      if (keep.length === 0) return undefined;
      out.push(keep);
    }
    return out;
  }

  walk(k: number, domains: readonly Option[][]): void {
    for (const o of domains[0]) {
      if (this.capped || 2 * o.d > this.min + TIE_KM) return; // sorted by distance: every later stop is farther
      this.cur.length = k;
      this.cur[k] = o;
      if (this.evaluated >= this.cap) {
        this.capped = true;
        return;
      }
      if (domains.length === 1) {
        this.evaluated++;
        this.record(this.km());
      } else {
        const rest = domains.slice(1);
        const later = k + 2 <= MAX_ROUTE_STOPS ? this.feasible(k, rest) : rest;
        if (later) this.walk(k + 1, later);
      }
    }
  }

  /** The winner among the combinations within the tolerance of the shortest: more markets, then table order. */
  best(): Found {
    return this.found.filter((f) => f.km <= this.min + TIE_KM).reduce((a, b) => (before(b, a) ? b : a));
  }
}

/** The stops of the lists chosen together; `lists` must all be non-empty. `cap` is for tests. */
export function chooseStops(
  home: LatLng,
  lists: readonly (readonly StopChoice[])[],
  cap = MAX_EVALUATIONS,
): StopsChosen {
  const search = new Search(home, lists, cap);
  search.start();
  search.walk(0, search.options);
  const picks = search.best().ns.map((n, k) => lists[k][n]);
  return {
    picks,
    route: tourOf(
      home,
      picks.map((p) => ({ choice: p })),
    ),
    capped: search.capped,
    evaluated: search.evaluated,
  };
}
