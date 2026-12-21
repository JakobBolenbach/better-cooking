// The search for the best sets of stores (ADR 0012 D7, amended 21.12.2026): the best plan per number of stores up to the user's maximum. There is no upper bound of stores; the work
// is bounded by computation instead. While every set of stores up to the maximum fits `EXACT_SETS` each one is built and ranked, in lexical order, so a tie stays with the earlier
// set. Beyond it the search is a heuristic that is as deterministic: per number of stores it takes the best plan of one store fewer, adds the store that makes the plan best, then
// swaps one store for another as long as that makes it better; all inside `SET_EVALUATIONS` plans and the evaluations of the stop choice. Pure. Tested in tests/shopSetSearch.test.ts.

import { buildPlan } from "./shopPlanBuild";
import type { Built, Context } from "./shopPlanBuild";
import { planBetter } from "./shopVariants";

/** Largest number of sets that are all built and ranked (the largest case before 21.12.2026 was 8 candidates up to 4 stores, 162 sets; 8 candidates up to 8 stores are 255). */
export const EXACT_SETS = 500;
/** Plans the heuristic builds at most for one search (a plan costs 0.03 to 0.2 ms, most of it the tour). */
export const SET_EVALUATIONS = 1000;
/** Evaluations of the stop choice (src/shopStopChoice.ts) the heuristic may use, of the budget of the plan run: three quarters of it. */
export const HEURISTIC_TOUR_EVALUATIONS = 30000;
/** The heuristic stops when this many numbers of stores in a row are no better than the best before them: more stores only add trips and costs then. */
export const PATIENCE = 3;
/** A number of stores whose sets are at most this many is searched exactly even in the heuristic (the best pair is rarely the best single store plus one). */
export const LEVEL_SETS = 300;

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

/** The number of sets of k stores for k from `from` to `to`, `free` stores to choose from and `required` ones in every set. */
export function setCount(free: number, required: number, from: number, to: number): number {
  let total = 0;
  for (let k = Math.max(1, from); k <= to; k++) {
    const pick = k - required;
    if (pick < 0 || pick > free) continue;
    let c = 1;
    for (let i = 1; i <= Math.min(pick, free - pick); i++) c = (c * (free - i + 1)) / i;
    total += c;
  }
  return total;
}

export interface SetsFound {
  /** Index k - 1: the best plan with k stores (null: none). */
  byCount: (Built | null)[];
  /** The budget ended the search before it was done: not every combination was tried. */
  cut: boolean;
}

/** Every set of up to n stores, built and ranked. */
function exact(ctx: Context, required: number[], n: number): (Built | null)[] {
  const byCount: (Built | null)[] = Array.from({ length: n }, () => null);
  for (let k = Math.max(1, required.length); k <= n; k++)
    for (const subset of subsetsWith(ctx.stores.length, k, required)) {
      const built = buildPlan(ctx, subset, false);
      if (built && better(built, byCount[k - 1])) byCount[k - 1] = built;
    }
  return byCount;
}

/** The heuristic: one number of stores after the other, each from the best set of the one before. `cut` when the budget ends it; it ends by itself, not cut, when more stores stop paying. */
function greedy(ctx: Context, required: number[], n: number): SetsFound {
  const byCount: (Built | null)[] = Array.from({ length: n }, () => null);
  let left = SET_EVALUATIONS;
  if (ctx.tour?.budget) ctx.tour.budget.left = Math.min(ctx.tour.budget.left, HEURISTIC_TOUR_EVALUATIONS);
  // A plan whose tour needs more evaluations than the plan run has left costs at least `MIN_EVALUATIONS` more: no more plans then.
  const spent = (): boolean => left <= 0 || (ctx.tour?.budget?.left ?? 1) <= 0;
  const build = (subset: number[]): Built | null => {
    left--;
    return buildPlan(
      ctx,
      [...subset].sort((a, b) => a - b),
      false,
    );
  };
  const free = ctx.stores.map((_, i) => i).filter((i) => !required.includes(i));
  /** The best plan that swaps one store that is not required for another one, repeated as long as that makes it better. */
  const swapped = (start: Built): Built => {
    let best = start;
    for (let from = start, again = true; again && !spent(); from = best) {
      for (const out of from.subset.filter((i) => !required.includes(i)))
        for (const into of free) {
          if (from.subset.includes(into) || spent()) continue;
          const built = build([...from.subset.filter((i) => i !== out), into]);
          if (built && better(built, best)) best = built;
        }
      again = best !== from;
    }
    return best;
  };
  /** The sets with one more store than `base` (the required stores alone at the start). */
  const candidates = (k: number, base: Built | null): number[][] =>
    k === required.length
      ? [required]
      : free.filter((i) => !base?.subset.includes(i)).map((i) => [...(base?.subset ?? []), i]);
  const first = Math.max(1, required.length);
  let top: Built | null = null;
  let worse = 0;
  for (let k = first; k <= n; k++) {
    const base = k === first ? null : byCount[k - 2];
    if (k > first && !base) break;
    let best: Built | null = null;
    const wide = setCount(free.length, required.length, k, k) <= LEVEL_SETS;
    for (const set of wide ? subsetsWith(ctx.stores.length, k, required) : candidates(k, base)) {
      if (spent()) return { byCount, cut: true };
      const built = build(set);
      if (built && better(built, best)) best = built;
    }
    if (!best) break;
    // With one store, or when every set was tried, nothing is left to swap.
    if (!wide) best = swapped(best);
    byCount[k - 1] = best;
    if (spent()) return { byCount, cut: true };
    if (better(best, top)) [top, worse] = [best, 0];
    else if (++worse >= PATIENCE) break;
  }
  return { byCount, cut: false };
}

/** The best plan per number of stores, 1 to `n` (more when stores are required: `required` stores are in every set). */
export function searchSets(ctx: Context): SetsFound {
  // The stores the user pinned items to are in every set, so a set may hold more stores than the limit (#659): pins win over the maximum.
  const required = [...ctx.required].sort((a, b) => a - b);
  const n = Math.min(Math.max(ctx.s.maxStores, required.length), ctx.stores.length);
  if (setCount(ctx.stores.length - required.length, required.length, 1, n) <= EXACT_SETS)
    return { byCount: exact(ctx, required, n), cut: false };
  return greedy(ctx, required, n);
}
