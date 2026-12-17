// The maximum of stores against the stores the user chose by hand (#675, ADR 0012 amended 17.12.2026): the maximum binds, but a choice of the user is never ignored, so when more stores
// are chosen than the maximum allows the plan keeps visiting all of them and says so. This file says whether that is the case and which way out the page offers. Pure, no Obsidian.
// Tested in tests/shopMaxNotice.test.ts.
import { DEFAULT_SHOP_SETTINGS, MAX_STORES } from "./shopPrices";

/** The sentence of the recommendation: `pinned` stores are chosen, the maximum is `max`. `raiseTo`: the maximum that would hold them (a button sets it); null when even the highest maximum is too low, then the way out is to take a choice back. */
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

type Pins = Readonly<Record<number, string>>;
type Stops = readonly { name: string; lines: readonly { item?: number }[] }[];

/** The sheet of an item: its line at the store the plan buys it, else, without a line, as an item without a price. */
export function sheetOf(stores: Stops, item: number): { store: string; item: number; unpriced?: true } {
  const at = stores.find((st) => st.lines.some((l) => l.item === item));
  return at ? { store: at.name, item } : { store: "", item, unpriced: true };
}

/** One entry per store the items are chosen at (in the order of the first item): the store, and the first item chosen there, so "take a choice back" can name the store to give up and open an item of it. */
export function pinnedStops(view: { pins: Pins; itemNames: readonly string[]; stores: Stops }): {
  store: string;
  item: number;
  name: string;
}[] {
  const seen = new Set<string>();
  return Object.keys(view.pins)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap((item) => {
      const store = view.pins[item];
      if (seen.has(store)) return [];
      seen.add(store);
      return [{ store, item, name: view.itemNames[item] ?? "" }];
    });
}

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

/** The maximum the setting can hold: a whole number from 1 to `MAX_STORES`. */
export const clampMax = (n: number): number =>
  Number.isNaN(n) ? DEFAULT_SHOP_SETTINGS.maxStores : Math.min(MAX_STORES, Math.max(1, Math.round(n)));
