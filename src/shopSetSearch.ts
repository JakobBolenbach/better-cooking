// The search for the best sets of stores (ADR 0012 D7, amended 21.12.2026): the best plan per number of stores up to the user's maximum. There is no upper bound of stores (here
// stores are the chains and hand-only stores of the plan, one stop per chain, D8); the work is bounded by one budget of plans instead (`SET_BUDGET`). A number of stores whose sets all
// fit what is left of the budget is searched exactly: every set is built and ranked in lexical order, so a tie stays with the earlier set. A number whose sets do not fit is searched by
// a heuristic that is as deterministic: the best plan of one store fewer plus the store that makes it best, then swaps of one store for another as long as that makes it better.
// A set is built once (a memo). When the budget ends the search the best plan found for the number of stores in hand stays. Pure. Tested in tests/shopSetSearch.test.ts.

import { buildPlan } from "./shopPlanBuild";
import type { Built, Context } from "./shopPlanBuild";
import { MAX_ROUTE_STOPS } from "./geoRoute";
import { planBetter } from "./shopVariants";

/** The budget of one search, in plans (sets of stores) built. */
export const SET_BUDGET = 1000;
/**
 * What a plan takes from the budget once the evaluations of the stop choice are spent (src/shopStopChoice.ts): such a set still gets `MIN_EVALUATIONS` and costs 0.1 to 0.3 ms
 * against 0.03 ms for a plan with one stop per chain (measured), so 4 units.
 */
export const SPENT_COST = 4;
/** The search ends when this many numbers of stores in a row are no better than the best before them: more stores only add trips and costs then. */
export const PATIENCE = 3;
/** The heuristic adds a store to this many of the best sets of one store fewer, not only to the best one: the best set of k stores is often not the best of k - 1 plus one. */
export const BEAM = 4;

/** All index lists of size k in lexical order (so ties resolve by store order). */
function* combinations(n: number, k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = from; i <= n - (k - acc.length); i++) yield* combinations(n, k, i + 1, [...acc, i]);
}

/** The sets of k stores out of n that hold every store of `required`, in the order `combinations` gives (without `required`: all of them). */
function* subsetsWith(n: number, k: number, required: readonly number[]): Generator<number[]> {
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !required.includes(i));
  for (const rest of combinations(free.length, k - required.length))
    yield [...required, ...rest.map((i) => free[i])].sort((a, b) => a - b);
}

/** Fewer missing items first, then a lower choice number; on a tie the earlier plan stays (fewer stores, then store order). */
const better = (a: Built, b: Built | null): boolean => planBetter(a.plan, b?.plan ?? null);

/** The number of sets of exactly k stores when `free` stores may be chosen and `required` ones are in every set. */
export function setCount(free: number, required: number, k: number): number {
  const pick = k - required;
  if (pick < 0 || pick > free) return 0;
  let c = 1;
  for (let i = 1; i <= Math.min(pick, free - pick); i++) c = (c * (free - i + 1)) / i;
  return c;
}

export interface SetsFound {
  /** Index k - 1: the best plan with k stores (null: none found). */
  byCount: (Built | null)[];
  /** The numbers of stores whose plan is the heuristic's: the best found, not proven the best. */
  inexact: ReadonlySet<number>;
  /** The budget ended the search before every number of stores was done. */
  ended: boolean;
}

class Search {
  readonly byCount: (Built | null)[];
  readonly inexact = new Set<number>();
  ended = false;
  private left = SET_BUDGET;
  private readonly memo = new Map<string, Built | null>();
  private readonly free: number[];

  constructor(
    private readonly ctx: Context,
    private readonly required: number[],
    private readonly n: number,
  ) {
    this.byCount = Array.from({ length: n }, () => null);
    this.free = ctx.stores.map((_, i) => i).filter((i) => !required.includes(i));
  }

  /** Whether the tours of the sets draw on the budget of the stop choice: a place is known and some chain has several stops. */
  private readonly touring = (): boolean => !!this.ctx.tour && this.ctx.stores.some((s) => (s.stops?.length ?? 0) > 1);

  /** What a plan of `size` stores takes from the budget: one unit, `SPENT_COST` once the stop choice has spent its evaluations, and double for more than `MAX_ROUTE_STOPS` stores (the order of their stops is found by the dearer nearest-first rule, 2 to 3 times the work). */
  private cost(size: number, spent: boolean): number {
    const big = this.touring() && size > MAX_ROUTE_STOPS ? 2 : 1;
    return (spent ? SPENT_COST : 1) * big;
  }

  /** Whether the stop choice has spent its evaluations: a plan then costs more. */
  private spent(): boolean {
    return (this.ctx.tour?.budget?.left ?? 1) <= 0;
  }

  /** The plan of a set, built once; a plan already built costs nothing. */
  private build(subset: number[]): Built | null {
    const sorted = [...subset].sort((a, b) => a - b);
    const key = sorted.join(",");
    if (this.memo.has(key)) return this.memo.get(key) ?? null;
    this.left -= this.cost(sorted.length, this.spent());
    const built = buildPlan(this.ctx, sorted, false);
    this.memo.set(key, built);
    return built;
  }

  /**
   * Every set of k stores, each at the cost of the moment. When the stop choice runs out of evaluations inside the level and the sets still to build at the dearer cost no longer fit
   * `left`, the rest of the level is left for the heuristic (`unfinished`): the budget is never overshot, and a level that was cheap all the way stays exact.
   */
  private exact(k: number, sets: number): { best: Built | null; unfinished: boolean } {
    let best: Built | null = null;
    let done = 0;
    for (const subset of subsetsWith(this.ctx.stores.length, k, this.required)) {
      if (done > 0 && (sets - done) * this.cost(k, this.spent()) > this.left) return { best, unfinished: true };
      const built = this.build(subset);
      done++;
      if (built && better(built, best)) best = built;
    }
    return { best, unfinished: false };
  }

  /** The best built sets of k stores (up to `BEAM`), the better first, on a tie the earlier built. */
  private top(k: number): Built[] {
    const sets = [...this.memo.values()].filter((b): b is Built => b !== null && b.subset.length === k);
    return sets.sort((x, y) => (better(x, y) ? -1 : better(y, x) ? 1 : 0)).slice(0, BEAM);
  }

  /** One store added to each of the best sets of one store fewer (`base`: the best of them, none for the first store), then swaps. */
  private heuristic(base: Built | null, k: number): Built | null {
    let best: Built | null = null;
    for (const from of base ? this.top(k - 1) : [null]) {
      for (const i of this.free) {
        if (from?.subset.includes(i)) continue;
        if (this.left <= 0) return this.stop(best);
        const built = this.build([...(from?.subset ?? []), i]);
        if (built && better(built, best)) best = built;
      }
    }
    // With no set to start from every store was tried.
    return best && base ? this.swapped(best) : best;
  }

  /** The best plan that swaps one store that is not required for another one, repeated as long as that makes it better. */
  private swapped(start: Built): Built {
    let best = start;
    for (let from: Built | null = start; from; from = best !== from ? best : null) {
      for (const out of from.subset.filter((i) => !this.required.includes(i)))
        for (const into of this.free) {
          if (from.subset.includes(into)) continue;
          if (this.left <= 0) return this.stop(best) ?? best;
          const built = this.build([...from.subset.filter((i) => i !== out), into]);
          if (built && better(built, best)) best = built;
        }
    }
    return best;
  }

  private stop(best: Built | null): Built | null {
    this.ended = true;
    return best;
  }

  run(): void {
    const first = Math.max(1, this.required.length);
    let top: Built | null = null;
    let worse = 0;
    for (let k = first; k <= this.n && !this.ended; k++) {
      const base = k === first ? null : this.byCount[k - 2];
      if (k > first && !base) break;
      // The one set of the required stores alone is always built.
      const sets = setCount(this.free.length, this.required.length, k);
      const fits = sets === 1 || sets * this.cost(k, this.spent()) <= this.left;
      const found = fits ? this.exact(k, sets) : { best: null, unfinished: true };
      let best = found.best;
      if (found.unfinished) {
        this.inexact.add(k);
        const rest = this.heuristic(base, k);
        if (rest && better(rest, best)) best = rest;
      }
      if (!best) break;
      this.byCount[k - 1] = best;
      if (better(best, top)) [top, worse] = [best, 0];
      else if (++worse >= PATIENCE) break;
    }
  }
}

/** The best plan per number of stores, 1 to `n` (more when stores are required: `required` stores are in every set). */
export function searchSets(ctx: Context): SetsFound {
  // The stores the user pinned items to are in every set, so a set may hold more stores than the limit (#659): pins win over the maximum.
  const required = [...ctx.required].sort((a, b) => a - b);
  const n = Math.min(Math.max(ctx.s.maxStores, required.length), ctx.stores.length);
  const search = new Search(ctx, required, n);
  search.run();
  return { byCount: search.byCount, inexact: search.inexact, ended: search.ended };
}
