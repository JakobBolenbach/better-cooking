// Items bought at a store chosen by hand (#659, ADR 0012, amended 16.12.2026): which of the candidate stores an item is pinned to. A pin names a store as the Stores note
// writes it (the chain's or the store's name); it is found among the stores the planner may use, and a pin to a store that is not among them (a store set to "no", a store removed)
// is ignored. A pinned store is part of every plan, also in "Only these stores" where it is not ticked. Pure, no Obsidian. Tested in tests/shopPlanPins.test.ts.

import { foldName } from "./shopPrices";
import { cleanStoreName } from "./shopping";
import type { ShopItem, ShopStore } from "./shopPlanTypes";

const fold = (name: string): string => foldName(cleanStoreName(name));

/** Does the pin name this store (by its id or its name, case and spacing aside)? */
export const pinMatches = (pin: string, st: Pick<ShopStore, "id" | "name">): boolean =>
  fold(pin) === fold(st.id) || fold(pin) === fold(st.name);

/** Per item, the place in `stores` of the store it is pinned to; undefined: no pin, or a store that is not among them. */
export const pinIndexes = (
  items: readonly Pick<ShopItem, "pin">[],
  stores: readonly ShopStore[],
): (number | undefined)[] =>
  items.map((it) => {
    if (!it.pin) return undefined;
    const at = stores.findIndex((st) => pinMatches(it.pin as string, st));
    return at < 0 ? undefined : at;
  });

/** The places of the stores some item is pinned to, once each, in order. */
export const pinnedStores = (pins: readonly (number | undefined)[]): number[] =>
  [...new Set(pins.filter((p): p is number => p !== undefined))].sort((a, b) => a - b);

/** The pinned items by their place, with the name of the store as the plan shows it; a pin to a store the planner may not use is left out. */
export const pinsOf = (items: readonly Pick<ShopItem, "pin">[], stores: readonly ShopStore[]): Record<number, string> =>
  Object.fromEntries(
    pinIndexes(items, stores).flatMap((at, i) => (at === undefined ? [] : [[i, stores[at].name] as const])),
  );

/** The used stores the plan does not visit, in the order they were given. */
export const otherStoresOf = (stores: readonly ShopStore[], visited: readonly { name: string }[]): string[] =>
  stores.map((st) => st.name).filter((n) => !visited.some((v) => v.name === n));
