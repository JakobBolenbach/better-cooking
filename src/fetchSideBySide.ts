// The chains of one price fetch run side by side (issue #387, ADR 0012, amended 04.12.2026 "chains side by side"): the order in which they start
// (the cheapest first, by a hand-written count of the requests of a full run of the chain, so the plan fills early; the chains that wait for the same host are served in
// that order too, the queue of a host is first come, first served: src/hostPace.ts) and the runner that starts them all and waits for all. Each
// chain keeps its own guarded fetch, request limit and byte budgets; what they share is the lock and the pause per host. Whatever a chain does inside
// stays in order. The reference step is no part of this: it starts after all chains are done (ADR 0012 D9). Pure, no Obsidian, no clock.
// Tested in tests/fetchSideBySide.test.ts and tests/fetchPricesService.test.ts.

/**
 * The requests a full run of a chain asks, from the README ("Network use") and the end-to-end run of 03.12.2026: Kaufland the offers page and the
 * store's offer list; Fristo the market page and its permanent prices; EDEKA the offer page of the market; REWE one search per due list item (40 is a usual list, at most 100); Globus the flyer file and one search per item; Penny about 18 (the market list,
 * the offers page, up to 15 category tiles, next week's page); Aldi Süd about 33 (26 flyer files, 7 pages of the main site); Aldi Nord two pages of offers,
 * the sitemap and one page per list item, so about as many as Aldi Süd for a normal list. This is a start-order hint and a tie-breaker, not a measure: chains of
 * different hosts do not wait for each other, so it only decides which chain's first request is sent first and who is served first when two chains wait
 * for the same host. The numbers are written by hand and may drift; a wrong order costs nothing but a little of "the plan fills early". A chain not
 * listed is asked after the listed ones.
 */
export const EXPECTED_REQUESTS: Readonly<Record<string, number>> = {
  kaufland: 2,
  fristo: 2,
  edeka: 1,
  rewe: 40,
  globus: 5,
  penny: 18,
  "aldi-sued": 33,
  "aldi-nord": 30,
};
const UNKNOWN_REQUESTS = 100;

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
 * whose work throws does not stop the others and does not lose their results: with `onError` its result is what that gives, without it the first
 * error is thrown after the last one ended.
 */
export async function runSideBySide<T extends { id: string }, R>(
  targets: readonly T[],
  work: (target: T) => Promise<R>,
  onError?: (target: T, error: unknown) => R,
): Promise<R[]> {
  const results = new Map<T, R>();
  const failures: unknown[] = [];
  await Promise.all(
    startOrder(targets).map(async (t) => {
      try {
        results.set(t, await work(t));
      } catch (e) {
        if (onError) results.set(t, onError(t, e));
        else failures.push(e);
      }
    }),
  );
  if (failures.length) throw failures[0];
  return targets.map((t) => results.get(t) as R);
}

/**
 * Like `runSideBySide`, but the targets that `later` picks (the chain with one big file, Lidl's flyer of 70 to 85 MB) start only when all the others are done:
 * the download would take the bandwidth of the other chains, whose requests then run into their timeouts (#688). The results stay in the order of `targets`.
 */
export async function runLargeLast<T extends { id: string }, R>(
  targets: readonly T[],
  later: (target: T) => boolean,
  work: (target: T) => Promise<R>,
  onError?: (target: T, error: unknown) => R,
): Promise<R[]> {
  const first = targets.filter((t) => !later(t));
  const last = targets.filter(later);
  const done = new Map<T, R>();
  for (const group of [first, last]) {
    const results = await runSideBySide(group, work, onError);
    group.forEach((t, i) => done.set(t, results[i] as R));
  }
  return targets.map((t) => done.get(t) as R);
}
