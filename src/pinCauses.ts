// Why a choice by hand (#659) names a store the planner may not use (#690): the cause the page names beside the choice. A choice for a store that is not among the stores the planner may use
// never forces anything; the cause says what the user can do (switch the chain on, take the choice back). Read from the Stores note as the planner reads it (`keyerOf`). Pure.
// Tested in tests/pinCauses.test.ts.
import type { ChainKeyer } from "./chainKeys";
import { foldName } from "./shopPrices";

/** `unknown`: no chain or store of that name; `noStore`: the chain has no store in the Stores note; `outside`: its stores are all outside the radius or have no position; `off`: all its stores are set to "no"; `searchFailed`: the store search failed and the region rule excludes it; `other`: none of these. */
export type PinCause = "unknown" | "noStore" | "outside" | "off" | "searchFailed" | "other";

export interface PinWhy {
  cause: PinCause;
  /** The id of the chain, when the name stands for one. */
  chain?: string;
}

/** The cause per store name the items are chosen at (the names as `ShopItem.pin` holds them). */
export function pinCauses(
  stores: Iterable<string>,
  keyer: ChainKeyer,
  searchFailed: readonly string[],
): Record<string, PinWhy> {
  const out: Record<string, PinWhy> = {};
  for (const store of stores) {
    const ref = keyer.refOf(store);
    if (!ref) {
      out[store] = { cause: "unknown" };
      continue;
    }
    const c = keyer.chains.get(ref.id);
    const failed = searchFailed.some((n) => foldName(n) === foldName(ref.name) || foldName(n) === foldName(ref.id));
    const cause: PinCause = !c
      ? failed
        ? "searchFailed"
        : "noStore"
      : c.stops > 0 && c.denied === c.stops
        ? "off"
        : c.used === 0
          ? failed
            ? "searchFailed"
            : "outside"
          : "other";
    out[store] = { cause, chain: ref.id };
  }
  return out;
}
