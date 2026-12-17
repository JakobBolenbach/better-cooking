// Prices, product choices and hand prices are keyed by chain (issue #327, ADR 0012 D8): the Store cell of a price row or of a product choice may name a
// chain ("Penny"), a stop of the stops table ("Penny Musterstadt") or a legacy store section with a chain (until the migration ran); a stop's or a
// store's name is read as its chain, and the chain's own name is the key. A store that no stop and no section ties to a chain (a local shop) stays
// as it is: hand-only stores are plan candidates through the price book. Nothing in the note is rewritten: this is a reading. Pure, no Obsidian.
// Tested in tests/chainKeys.test.ts.

import { chainOf } from "./chains";
import type { ChainSource } from "./chains/types";
import type { ProductChoice } from "./productChoices";
import { foldName } from "./shopPrices";
import { cleanStoreName } from "./shopping";
import { isUsed, placeOfText } from "./chainUse";
import { planStops } from "./stopsPlan";
import type { Stop } from "./stops";

/** The chain a store name stands for: its id and the name that keys prices (the display name of a built chain, else the chain text of the stop). */
export interface ChainRef {
  id: string;
  name: string;
  chain?: ChainSource;
}

export interface ChainKeyer {
  /** The chain a Store cell stands for; undefined for a hand-only store. */
  refOf(storeName: string): ChainRef | undefined;
  /** Every chain a stop names, by id, with the number of its stops of the used ones (`isUsed`: `yes`, or `auto` inside the radius) and of those the user set to `no`. */
  chains: ReadonlyMap<string, ChainRef & { stops: number; used: number; denied: number }>;
}

/** The id of the chain a stop names as the planner reads it: a built chain by its id, else the text of the note; undefined for a store without a chain. */
export const stopChainId = (stop: Pick<Stop, "chain" | "chainId">): string | undefined =>
  stop.chainId ? ((chainOf(stop.chainId) ?? chainOf(stop.chain))?.id ?? stop.chainId) : undefined;

/** Did the user switch the chain off: it has stops and all of them are set to `no` (ADR 0012 D8 (b)); it holds for every place, so the plan and the list read it alike. */
export const switchedOff = (keyer: ChainKeyer, chainId: string): boolean => {
  const c = keyer.chains.get(chainId);
  return !!c && c.stops > 0 && c.denied === c.stops;
};

const key = (name: string): string => foldName(cleanStoreName(name));

/** The keyer of a Stores note: stops of the table and legacy store sections with a chain, then the chains' own names. */
export function keyerOf(storesText: string): ChainKeyer {
  const byName = new Map<string, ChainRef>();
  const chains = new Map<string, ChainRef & { stops: number; used: number; denied: number }>();
  const place = placeOfText(storesText);
  for (const { stop } of planStops(storesText).stops) {
    if (!stop.chainId) continue;
    const built = chainOf(stop.chainId) ?? chainOf(stop.chain);
    const id = stopChainId(stop) ?? stop.chainId;
    const ref: ChainRef = { id, name: built?.name ?? (stop.chain || id), ...(built ? { chain: built } : {}) };
    const entry = chains.get(id) ?? { ...ref, stops: 0, used: 0, denied: 0 };
    entry.stops++;
    if (isUsed(stop, place)) entry.used++;
    if (stop.use === "no") entry.denied++;
    chains.set(id, entry);
    if (stop.name && !byName.has(key(stop.name))) byName.set(key(stop.name), ref);
  }
  return {
    chains,
    refOf(storeName) {
      const own = byName.get(key(storeName));
      if (own) return own;
      const built = chainOf(storeName);
      return built ? { id: built.id, name: built.name, chain: built } : undefined;
    },
  };
}

/** The product choices with the Store cell read as the chain's name where it names a stop, a legacy store or a chain; the rest as written. */
export function keyChoices(choices: readonly ProductChoice[], keyer: ChainKeyer): ProductChoice[] {
  return choices.map((c) => {
    const ref = keyer.refOf(c.store);
    return ref ? { ...c, store: ref.name } : c;
  });
}
