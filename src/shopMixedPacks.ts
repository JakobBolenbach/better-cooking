// The cheapest way to cover a need with the pack rows of one store (issue #238, ADR 0012): a small, bounded search over at most 24 rows
// ("1 x 500 g + 1 x 250 g" instead of "3 x 250 g"). A row is a price and the share of the need one pack holds (the need is 1).
// Ties: fewer packs, then the smaller surplus, then the earlier row. Pure, no Obsidian. Tested in tests/shopMixedPacks.test.ts.

export interface PackOption {
  /** EUR for one pack. */
  price: number;
  /** The share of the need one pack holds (0.5: two packs cover it). */
  capacity: number;
}
export interface CoverPart<T> {
  option: T;
  packs: number;
}
export interface Cover<T> {
  /** The packs to buy, the largest pack first. */
  parts: CoverPart<T>[];
  /** EUR, rounded to cents. */
  price: number;
}

/** Rows that are looked at, packs in all, and steps of the search: bounds that keep the search small and the answer deterministic. */
export const MAX_OPTIONS = 24;
const MAX_PACKS = 30;
const MAX_STEPS = 100_000;
const EPS = 1e-9;

interface Cand<T> {
  option: T;
  cents: number;
  capacity: number;
  max: number;
}
interface Best<T> {
  cents: number;
  packs: number;
  surplus: number;
  counts: number[];
  cands: Cand<T>[];
}

const better = (
  a: { cents: number; packs: number; surplus: number },
  b: { cents: number; packs: number; surplus: number },
) => (a.cents !== b.cents ? a.cents < b.cents : a.packs !== b.packs ? a.packs < b.packs : a.surplus < b.surplus - EPS);

/** Rows worth taking; at most MAX_OPTIONS, the cheapest per content first. */
function candidates<T extends PackOption>(options: T[]): Cand<T>[] {
  const all = options
    .map((option) => ({ option, cents: Math.round(option.price * 100), capacity: option.capacity }))
    .filter((c) => Number.isFinite(c.cents) && c.cents >= 0 && Number.isFinite(c.capacity) && c.capacity > 0);
  // Dearer and not larger than another row: never taken. Equal price but larger is not dominated (the smaller surplus decides).
  const kept = all.filter(
    (c, i) =>
      !all.some(
        (o, j) =>
          j !== i &&
          o.capacity >= c.capacity - EPS &&
          (o.cents < c.cents || (o.cents === c.cents && Math.abs(o.capacity - c.capacity) <= EPS && j < i)),
      ),
  );
  return kept
    .sort((a, b) => a.cents / a.capacity - b.cents / b.capacity)
    .slice(0, MAX_OPTIONS)
    .map((c) => ({ ...c, max: Math.min(MAX_PACKS, Math.ceil(1 / c.capacity - EPS)) }));
}

/** The cheapest combination of the rows whose content is at least the need; null without a row, or when it takes more than MAX_PACKS packs. */
export function cheapestCover<T extends PackOption>(options: T[]): Cover<T> | null {
  const cands = candidates(options);
  if (cands.length === 0) return null;
  const rate = Math.min(...cands.map((c) => c.cents / c.capacity));
  const held: { best?: Best<T> } = {};
  let steps = 0;
  const counts: number[] = cands.map(() => 0);
  const go = (i: number, left: number, cents: number, packs: number): void => {
    if (steps++ > MAX_STEPS) return;
    if (left <= EPS) {
      const found = { cents, packs, surplus: -left, counts: [...counts], cands };
      if (!held.best || better(found, held.best)) held.best = found;
      return;
    }
    if (i === cands.length || (held.best && cents + left * rate > held.best.cents + EPS)) return;
    const c = cands[i];
    const most = Math.min(c.max, MAX_PACKS - packs, Math.ceil(left / c.capacity - EPS));
    for (let n = most; n >= 0; n--) {
      counts[i] = n;
      go(i + 1, left - n * c.capacity, cents + n * c.cents, packs + n);
    }
    counts[i] = 0;
  };
  go(0, 1, 0, 0);
  const found = held.best;
  if (!found) return null;
  const parts = found.counts
    .map((packs, i) => ({ option: found.cands[i].option, packs, capacity: found.cands[i].capacity }))
    .filter((p) => p.packs > 0)
    .sort((a, b) => b.capacity - a.capacity)
    .map(({ option, packs }) => ({ option, packs }));
  return { parts, price: found.cents / 100 };
}
