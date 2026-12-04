// The chains of one price fetch run side by side (issue #387, ADR 0012, amended 04.12.2026 "chains side by side"): the order in which they start
// (the cheapest first, by the requests a normal run of the chain asks, so the plan fills early; the chains that wait for the same host are served in
// that order too, the queue of a host is first come, first served: src/hostPace.ts) and the runner that starts them all and waits for all. Each
// chain keeps its own guarded fetch, request limit and byte budgets; what they share is the lock and the pause per host. Whatever a chain does inside
// stays in order. The reference step is no part of this: it starts after all chains are done (ADR 0012 D9). Pure, no Obsidian, no clock.
// Tested in tests/fetchSideBySide.test.ts and tests/fetchPricesService.test.ts.

/**
 * The requests a normal run of a chain asks, counted from the chains' code (src/chains/) for a few items without a price: Kaufland the offers page and
 * the store's offer list; Fristo the market page (and its permanent prices); Globus the flyer file and one search per item; Penny the market list, the
 * offers page, a handful of category tiles and next week's page; the two Aldi chains the flyer pages or offers, the sitemap and one page per item.
 * Only the order of these numbers matters. A chain not listed is asked after the listed ones.
 */
export const EXPECTED_REQUESTS: Readonly<Record<string, number>> = {
  kaufland: 2,
  fristo: 2,
  globus: 5,
  penny: 7,
  "aldi-sued": 12,
  "aldi-nord": 12,
};
const UNKNOWN_REQUESTS = 20;

/** The targets in the order they start: fewest expected requests first, the order of the Stores note among equals. Does not change `targets`. */
export function startOrder<T extends { id: string }>(targets: readonly T[]): T[] {
  const cost = (t: T): number => EXPECTED_REQUESTS[t.id] ?? UNKNOWN_REQUESTS;
  return targets
    .map((t, i) => ({ t, i }))
    .sort((a, b) => cost(a.t) - cost(b.t) || a.i - b.i)
    .map((x) => x.t);
}

/**
 * Starts `work` for every target in `startOrder`, all at once, and resolves with the results in the order of `targets` when all are done. A target
 * whose work throws does not stop the others; the first error is thrown after the last one ended.
 */
export async function runSideBySide<T extends { id: string }, R>(
  targets: readonly T[],
  work: (target: T) => Promise<R>,
): Promise<R[]> {
  const results = new Map<T, R>();
  const failures: unknown[] = [];
  await Promise.all(
    startOrder(targets).map(async (t) => {
      try {
        results.set(t, await work(t));
      } catch (e) {
        failures.push(e);
      }
    }),
  );
  if (failures.length) throw failures[0];
  return targets.map((t) => results.get(t) as R);
}
