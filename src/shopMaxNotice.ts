// The maximum of stores against the stores the user chose by hand (#675, ADR 0012 amended 17.12.2026): the maximum binds, but a choice of the user is never ignored, so when more stores
// are chosen than the maximum allows the plan keeps visiting all of them and says so. This file says whether that is the case and which way out the page offers. Pure, no Obsidian.
// Tested in tests/shopMaxNotice.test.ts.
import { DEFAULT_SHOP_SETTINGS } from "./shopPrices";

/** The sentence of the recommendation: `pinned` stores are chosen, the maximum is `max`; `raiseTo` is the maximum that would hold them (a button sets it). */
export interface MaxNotice {
  pinned: number;
  max: number;
  raiseTo: number;
}

/** The number of different stores the items are chosen at (`pins` of the plan view: item place to store name). */
export const pinnedCount = (pins: Readonly<Record<number, string>>): number => new Set(Object.values(pins)).size;

/**
 * Null while the chosen stores fit the maximum. In "Only these stores" the user picks the stores and the maximum does not apply. The maximum has no upper bound (ADR 0012 D7, 21.12.2026), so
 * raising it to the number of chosen stores is always a way out: stores chosen by hand are candidates of the plan, and the stepper goes up to the number of candidates.
 */
export function maxNotice(pinned: number, max: number, mode: "atMost" | "chosen"): MaxNotice | null {
  if (mode !== "atMost" || pinned <= max) return null;
  return { pinned, max, raiseTo: pinned };
}

type Pins = Readonly<Record<number, string>>;

/**
 * The number of stores items would be chosen at if `item` were chosen at `store`, when that is more than `max` and `store` is new to the stores chosen by hand for the other items
 * (a store that is chosen already adds none); else null. The sheet "Buy at" says it quietly beside the row.
 */
export function wouldExceed(pins: Pins, item: number, store: string, max: number): number | null {
  const others = new Set(Object.entries(pins).flatMap(([i, st]) => (Number(i) === item ? [] : [st])));
  // The store the item is chosen at now is no new choice.
  if (others.has(store) || pins[item] === store) return null;
  return others.size + 1 > max ? others.size + 1 : null;
}

/** The maximum the setting can hold: a whole number from 1, no upper bound. */
export const clampMax = (n: number): number =>
  Number.isFinite(n) ? Math.max(1, Math.round(n)) : DEFAULT_SHOP_SETTINGS.maxStores;
