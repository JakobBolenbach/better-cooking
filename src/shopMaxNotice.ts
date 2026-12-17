// The maximum of stores against the stores the user chose by hand (#675, ADR 0012 amended 17.12.2026): the maximum binds, but a choice of the user is never ignored, so when more stores
// are chosen than the maximum allows the plan keeps visiting all of them and says so. This file says whether that is the case and which way out the page offers. Pure, no Obsidian.
// Tested in tests/shopMaxNotice.test.ts.
import { MAX_STORES } from "./shopPrices";

/** The sentence above the plan: `pinned` stores are chosen, the maximum is `max`. `raiseTo`: the maximum that would hold them (a button sets it); null when even the highest maximum is too low, then the way out is to take a choice back. */
export interface MaxNotice {
  pinned: number;
  max: number;
  raiseTo: number | null;
}

/** The number of different stores the items are chosen at (`pins` of the plan view: item place to store name). */
export const pinnedCount = (pins: Readonly<Record<number, string>>): number => new Set(Object.values(pins)).size;

/**
 * Null while the chosen stores fit the maximum. In "Only these stores" the user picks the stores and the maximum does not apply. The highest maximum the setting allows is MAX_STORES (the plan
 * search tries every set of stores up to it and every order of the stops up to MAX_STORES + 1); stores chosen by hand are not searched, so more than MAX_STORES of them are visited all the same, only
 * the button to raise the maximum is no way out then.
 */
export function maxNotice(pinned: number, max: number, mode: "atMost" | "chosen"): MaxNotice | null {
  if (mode !== "atMost" || pinned <= max) return null;
  return { pinned, max, raiseTo: pinned <= MAX_STORES ? pinned : null };
}

/** Where "take a choice back" leads: the price sheet of the first item chosen by hand, at the store the plan buys it (or, without a line, as an item without a price). Null when no item is chosen. */
export function pinTarget(view: {
  pins: Readonly<Record<number, string>>;
  stores: readonly { name: string; lines: readonly { item?: number }[] }[];
}): { store: string; item: number; unpriced?: true } | null {
  const item = Object.keys(view.pins)
    .map(Number)
    .sort((a, b) => a - b)[0];
  if (item === undefined) return null;
  const at = view.stores.find((st) => st.lines.some((l) => l.item === item));
  return at ? { store: at.name, item } : { store: "", item, unpriced: true };
}
