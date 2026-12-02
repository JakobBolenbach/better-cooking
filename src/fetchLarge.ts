// Which stores a run touches (issue #238, ADR 0012 "fetched prices"): the stores of a chain with one big download (Lidl's flyer PDF, about 70 MB;
// `ChainSource.large`) are fetched only by a run that the user started with the button that names the size (`RunRequest.large`), and by no other: not by
// "Fetch prices" and never by an automatic fetch, on a phone or on a computer. A run with `large` touches those stores and only those. Pure, no Obsidian.
// Tested in tests/fetchLarge.test.ts.

import { chainOf } from "./chains";
import type { StoreInfo } from "./storesNote";

/** Does the store's chain read one big download? */
export const isLarge = (store: Pick<StoreInfo, "chain">): boolean => chainOf(store.chain)?.large !== undefined;

/** The stores a run with this request touches: the big-download ones for `large`, all the others without it. */
export const storesForRun = <T extends Pick<StoreInfo, "chain">>(
  stores: readonly T[],
  large: boolean | undefined,
): T[] => stores.filter((s) => isLarge(s) === (large === true));
