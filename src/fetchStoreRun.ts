// One store's run of a chain (issue #238, ADR 0012 "Request limits", "Errors"): the chain gets the guarded fetch of its run (`createPriceGet`,
// one per chain and run, made by `chainGet` and shared by every store of that chain), so the pause per host, the limit of 100 requests, the
// end after a timeout and the rule that a host that refused is not asked again hold for all stores of the chain together: a second Kaufland
// store after a refusal sends no request. Every store has its own byte budgets from it, the offers 6 MB and the regular prices 12 MB (the
// button) or 4 MB (the automatic fetch, a later change). The offers of a market are read once per run (`offerCache`): two stores of a chain
// without market (Aldi Nord) share them. What voids a run (no rows of any part are written, the earlier rows stay): a refusal (blocked), a
// changed page (changed) or an error in either part, and no connection (offline) as the whole result of the offers part. What keeps rows: a cut
// (partial: a cancel, a timeout, a request or byte limit, or a lost connection that the chain survived on a page) and no connection in
// the regular part (a gap: the offers stay). Regular prices are asked for after offers that gave rows, also when those were cut, unless the
// shared `get` has ended (a cancel or a timeout): the byte budget is per part. A throw from a chain becomes the outcome with `failedOutcome`.
// The transport is injectable for tests. Tests: tests/fetchStoreRun.test.ts.

import {
  FetchFailure,
  type ChainOutcome,
  type ChainSource,
  type Get,
  type GetBinary,
  type KnownDocument,
  type Market,
  type OfferExtras,
  type PdfReader,
} from "./chains/types";
import type { HostPace } from "./hostPace";
import { failedOutcome, gaveRows } from "./fetchStatus";
import { budgeted, type Ledger } from "./largeBudget";
import type { StorePlan } from "./fetchPlan";
import type { StoreRun } from "./fetchMerge";
import {
  OFFER_BUDGET_BYTES,
  REGULAR_BUDGET_BYTES,
  createPriceGet,
  type BinaryTransport,
  type Clock,
  type PriceGet,
  type Transport,
} from "./priceFetch";

export interface RunOptions {
  today: string;
  stamp: string;
  /** The byte budget of the regular prices (default: the button's 12 MB). */
  regularBudget?: number;
  /** What the run read for offers already, by chain and market; the offers of the same market are not asked for twice. */
  offerCache?: Map<string, OffersRead>;
  /** The `flyer` the note holds (a chain that reads one big document, Lidl: an unchanged one is not downloaded again), and the PDF text reader. */
  known?: KnownDocument;
  pdf?: PdfReader;
  /** The budget of the day for the big download (src/largeBudget.ts); without it the file is not limited here. */
  ledger?: Ledger;
  /** Called when a part starts, and, for a big document, when its download starts, runs long (`late`) and its reading starts. */
  onStep?: (step: "offers" | "regular" | "flyer" | "late" | "reading") => void;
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

/** The binary `get` that notes a cancel, a limit, a timeout or a lost connection like `watched` does. */
function watchedBinary(get: GetBinary, mark: { cut: boolean }): GetBinary {
  return async (address) => {
    try {
      return await get(address);
    } catch (e) {
      if (e instanceof FetchFailure && CUTTING.has(e.kind)) mark.cut = true;
      throw e;
    }
  };
}

/** The big download of the run: under the budget of the day when there is a ledger, and reporting when it runs long. */
function binaryOf(get: PriceGet, options: RunOptions): GetBinary {
  const slow = (): void => options.onStep?.("late");
  if (!options.ledger) return get.binary(undefined, { onSlow: slow });
  return budgeted((hooks) => get.binary(undefined, hooks), options.ledger, slow);
}

/** What a chain with one big document gets beyond `get`: the binary fetch, the PDF reader, the flyer the note knows, and where the read is. */
function extrasOf(chain: ChainSource, get: PriceGet, mark: { cut: boolean }, options: RunOptions): OfferExtras {
  if (!chain.large) return {};
  return {
    ...(options.known ? { known: options.known } : {}),
    binary: watchedBinary(binaryOf(get, options), mark),
    ...(options.pdf ? { pdf: options.pdf } : {}),
    stage: (stage) => options.onStep?.(stage === "download" ? "flyer" : "reading"),
  };
}

/** The guarded fetch of one chain for one run: made once, then given to every store of the chain. */
export const chainGet = (
  chain: ChainSource,
  transport?: Transport,
  pace?: HostPace,
  binaryTransport?: BinaryTransport,
  clock?: Clock,
): PriceGet =>
  createPriceGet(
    { hosts: chain.hosts, maxBytes: OFFER_BUDGET_BYTES },
    {
      ...(transport ? { transport } : {}),
      ...(pace ? { pace } : {}),
      ...(binaryTransport ? { binaryTransport } : {}),
      ...(clock ? { clock } : {}),
    },
  );

// The offers of a market are read once per run. A chain with one big document (Lidl's flyer) reads it once per region and run, whichever stores of the
// region there are, and at most one document per run (`PriceGet.binary`): the keys are the region alone, for what was really read (a download,
// also a failed one), and the region with what the store's note says (`known`), for "unchanged" and "read before", which only fit that note.
const offerKey = (chain: ChainSource, market: Market | null): string =>
  [chain.id, market?.id ?? "", market?.region ?? ""].join("|");
const largeKeys = (chain: ChainSource, market: Market | null, known?: KnownDocument): string[] => [
  [chain.id, market?.region ?? ""].join("|"),
  [chain.id, market?.region ?? "", known?.flyer ?? "", known?.tried ?? "", known?.offers ? "o" : ""].join("|"),
];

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
    const keys = chain.large ? largeKeys(chain, market, options.known) : [offerKey(chain, market)];
    const known = keys.map((k) => options.offerCache?.get(k)).find((r) => !!r);
    if (known) ({ outcome: offers, cut: offersCut } = known);
    else {
      options.onStep?.("offers");
      const mark = { cut: false };
      const budget = watched(get.budget(OFFER_BUDGET_BYTES), mark);
      const extras = extrasOf(chain, get, mark, options);
      offers = await attempt(get, () => chain.fetchOffers(market, budget, today, extras));
      offersCut = mark.cut;
      // What is cached under the region alone must fit every store of it: not "unchanged" and not "read before" (those depend on the store's note).
      const shared = !offers.same && !(offers.status === "partial" && offers.products.length === 0 && !offersCut);
      keys.forEach((k, i) => {
        if (i === keys.length - 1 || shared) options.offerCache?.set(k, { outcome: offers!, cut: offersCut });
      });
    }
  }
  const fetchRegular = chain.fetchRegular?.bind(chain);
  // Only a `get` that has ended (a cancel or a timeout, which end the whole `PriceGet`) stops the regular part after offers that were cut
  // (their rows stay, the missing part is a gap). A spent offers budget or a lost connection on the offers page does not: the regular
  // prices have their own budget and their own pages. A refusal, a changed page or an error in the offers void the run: nothing more is asked.
  if (fetchRegular && plan.wanted.length && !get.ended() && (!offers || gaveRows(offers))) {
    options.onStep?.("regular");
    const budget = get.budget(options.regularBudget ?? REGULAR_BUDGET_BYTES);
    regular = await attempt(get, () => fetchRegular(market, plan.wanted, budget, today));
    // No connection in the regular part is a gap, the offers stay; a refusal, a changed page or an error there void the run (ADR "Errors").
    if (gaveRows(offers) && regular.status === "offline")
      regular = { ...regular, status: "partial", products: [], note: regular.note ?? "regular prices not read" };
    // A `partial` regular part that read no row and no miss asked nothing that counts (a gap, a spent request limit, a cancel): `wanted`
    // stays empty so that remembered misses are not erased (a forced run asks for them again).
    const asked = regular.status !== "partial" || regular.products.length > 0 || (regular.misses?.length ?? 0) > 0;
    return { chain, market, today, stamp, offers, offersCut, regular, wanted: asked ? plan.wanted : [] };
  }
  return { chain, market, today, stamp, offers, offersCut, regular, wanted: [] };
}
