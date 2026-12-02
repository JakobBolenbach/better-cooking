// One store's run of a chain (issue #238, ADR 0012 "Request limits", "Errors"): the chain gets the guarded fetch of its run (`createPriceGet`,
// one per chain and run, made by `chainGet` and shared by every store of that chain), so the pause per host, the limit of 100 requests, the
// end after a timeout and the rule that a host that refused is not asked again hold for all stores of the chain together: a second Kaufland
// store after a refusal sends no request. Every store has its own byte budgets from it, the offers 6 MB and the regular prices 12 MB (the
// button) or 4 MB (the automatic fetch, a later change). The offers of a market are read once per run (`offerCache`): two stores of a chain
// without market (Aldi Nord) share them. A refusal, a changed page, no connection or an error in the offers ends the run of that store (the host
// would refuse again, or is gone): regular prices are not asked for after it. A cut of the offers (a timeout, a cancel, a limit) also
// ends it but keeps the offers read; no connection in the regular part keeps the offers too (a gap): only a refusal or a changed page voids the run. A throw from a chain becomes the outcome with `failedOutcome`.
// The transport is injectable for tests. Tests: tests/fetchStoreRun.test.ts.

import { FetchFailure, type ChainOutcome, type ChainSource, type Get, type Market } from "./chains/types";
import { failedOutcome } from "./fetchStatus";
import type { StorePlan } from "./fetchPlan";
import type { StoreRun } from "./fetchMerge";
import { OFFER_BUDGET_BYTES, REGULAR_BUDGET_BYTES, createPriceGet, type PriceGet, type Transport } from "./priceFetch";

export interface RunOptions {
  today: string;
  stamp: string;
  /** The byte budget of the regular prices (default: the button's 12 MB). */
  regularBudget?: number;
  /** What the run read for offers already, by chain and market; the offers of the same market are not asked for twice. */
  offerCache?: Map<string, OffersRead>;
  /** Called when a part starts. */
  onStep?: (step: "offers" | "regular") => void;
}

/** The offers of one market as read in a run, and whether a cancel, a limit, a timeout or a lost connection cut the reading. */
export interface OffersRead {
  outcome: ChainOutcome;
  cut: boolean;
}

const CUTTING = new Set(["limit", "cancelled", "timeout", "offline"]);

/** The `get` that notes when a request failed by a cancel, a limit, a timeout or a lost connection, even if the chain goes on with what it has. */
function watched(get: Get, mark: { cut: boolean }): Get {
  return async (address, options) => {
    try {
      return await get(address, options);
    } catch (e) {
      if (e instanceof FetchFailure && CUTTING.has(e.kind)) mark.cut = true;
      throw e;
    }
  };
}

/** The guarded fetch of one chain for one run: made once, then given to every store of the chain. */
export const chainGet = (chain: ChainSource, transport?: Transport): PriceGet =>
  createPriceGet({ hosts: chain.hosts, maxBytes: OFFER_BUDGET_BYTES }, transport ? { transport } : {});

const offerKey = (chain: ChainSource, market: Market | null): string =>
  [chain.id, market?.id ?? "", market?.region ?? ""].join("|");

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
  get: PriceGet,
  options: RunOptions,
): Promise<StoreRun> {
  const { today, stamp } = options;
  let offers: ChainOutcome | undefined;
  let offersCut = false;
  let regular: ChainOutcome | undefined;
  if (plan.offers) {
    const key = offerKey(chain, market);
    const known = options.offerCache?.get(key);
    if (known) ({ outcome: offers, cut: offersCut } = known);
    else {
      options.onStep?.("offers");
      const mark = { cut: false };
      const budget = watched(get.budget(OFFER_BUDGET_BYTES), mark);
      offers = await attempt(get, () => chain.fetchOffers(market, budget, today));
      offersCut = mark.cut;
      options.offerCache?.set(key, { outcome: offers, cut: offersCut });
    }
  }
  const fetchRegular = chain.fetchRegular?.bind(chain);
  // Offers cut by a timeout, a cancel, a limit or a lost connection end the run of the store: the shared `get` would fail every further
  // request, so no regular prices are asked for and the offers read so far stay (the missing part is a gap).
  if (fetchRegular && plan.wanted.length && (!offers || (ok(offers) && !offersCut))) {
    options.onStep?.("regular");
    const budget = get.budget(options.regularBudget ?? REGULAR_BUDGET_BYTES);
    regular = await attempt(get, () => fetchRegular(market, plan.wanted, budget, today));
    // Only a refusal or a changed page of the regular part ends the whole run (ADR "Errors"): no connection there is a gap, the offers stay.
    if (offers && ok(offers) && regular.status === "offline")
      regular = { ...regular, status: "partial", products: [], note: regular.note ?? "regular prices not read" };
  }
  return { chain, market, today, stamp, offers, offersCut, regular, wanted: regular ? plan.wanted : [] };
}
