// One store's run of a chain (issue #238, ADR 0012 "Request limits", "Errors"): the chain gets one guarded fetch (`createPriceGet`) for the
// whole store and run, so the pause per host, the limit of 100 requests and the end after a timeout hold for offers and regular prices
// together; the offers have a byte budget of 6 MB, the regular prices of 12 MB (the button) or 4 MB (the automatic fetch, a later change).
// A refusal, a changed page, no connection or an error in the offers ends the run of that store (the host would refuse again, or is gone):
// regular prices are not asked for after it. A throw from a chain becomes the outcome with `failedOutcome`. The transport is injectable for
// tests. Tests: tests/fetchStoreRun.test.ts.

import type { ChainOutcome, ChainSource, Market } from "./chains/types";
import { failedOutcome } from "./fetchStatus";
import type { StorePlan } from "./fetchPlan";
import type { StoreRun } from "./fetchMerge";
import { OFFER_BUDGET_BYTES, REGULAR_BUDGET_BYTES, createPriceGet, type PriceGet, type Transport } from "./priceFetch";

export interface RunOptions {
  today: string;
  stamp: string;
  /** The byte budget of the regular prices (default: the button's 12 MB). */
  regularBudget?: number;
  transport?: Transport;
  /** Called with the guarded fetch of the store, so the caller can cancel it. */
  onGet?: (get: PriceGet) => void;
  /** Called when a part starts. */
  onStep?: (step: "offers" | "regular") => void;
}

const ok = (o: ChainOutcome | undefined): boolean => o?.status === "ok" || o?.status === "partial";

async function attempt(get: PriceGet, work: () => Promise<ChainOutcome>): Promise<ChainOutcome> {
  try {
    return await work();
  } catch (e) {
    return failedOutcome(e, get.stats().urls);
  }
}

/** Runs what `plan` says at one store and gives what the chain read. */
export async function runStore(
  chain: ChainSource,
  market: Market | null,
  plan: StorePlan,
  options: RunOptions,
): Promise<StoreRun> {
  const get = createPriceGet(
    { hosts: chain.hosts, maxBytes: OFFER_BUDGET_BYTES },
    options.transport ? { transport: options.transport } : {},
  );
  options.onGet?.(get);
  const { today, stamp } = options;
  let offers: ChainOutcome | undefined;
  let regular: ChainOutcome | undefined;
  if (plan.offers) {
    options.onStep?.("offers");
    offers = await attempt(get, () => chain.fetchOffers(market, get.get, today));
  }
  const fetchRegular = chain.fetchRegular?.bind(chain);
  if (fetchRegular && plan.wanted.length && (!offers || ok(offers))) {
    options.onStep?.("regular");
    const budget = get.budget(options.regularBudget ?? REGULAR_BUDGET_BYTES);
    regular = await attempt(get, () => fetchRegular(market, plan.wanted, budget, today));
  }
  return { chain, market, today, stamp, offers, regular, wanted: regular ? plan.wanted : [] };
}
