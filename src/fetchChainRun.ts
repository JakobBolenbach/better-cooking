// One chain's run (issue #238, ADR 0012 "Request limits", "Errors", D1): the chain gets the guarded fetch of its run (`createPriceGet`, one per
// chain and run, made by `chainGet`), so the pause per host, the limit of 100 requests, the end after a timeout and the rule that a host that
// refused is not asked again hold for the whole run of the chain. The chain has its own byte budgets from it, the offers 6 MB and the regular
// prices 12 MB (the button) or 4 MB (the automatic fetch). A run reads one market per chain (the representative one, src/chainUse.ts), so the
// offers are read once and nothing is cached between stores. What voids a run (no rows of any part are written, the earlier rows stay): a
// refusal (blocked), a changed page (changed) or an error in either part, and no connection (offline) as the whole result of the offers part.
// What keeps rows: a cut (partial: a cancel, a timeout, a request or byte limit, or a lost connection that the chain survived on a page) and no
// connection in the regular part (a gap: the offers stay). Regular prices are asked for after offers that gave rows, also when those were cut,
// unless the shared `get` has ended (a cancel or a timeout): the byte budget is per part. A throw from a chain becomes the outcome with
// `failedOutcome`. The transport is injectable for tests. Tests: tests/fetchChainRun.test.ts.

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
  type WantedItem,
} from "./chains/types";
import type { HostPace } from "./hostPace";
import { failedOutcome, gaveRows } from "./fetchStatus";
import { budgeted, type Hold, type Ledger } from "./largeBudget";
import type { StorePlan } from "./fetchPlan";
import type { ChainRun } from "./fetchMerge";
import {
  OFFER_BUDGET_BYTES,
  REGULAR_BUDGET_BYTES,
  createPriceGet,
  type BinaryTransport,
  type Clock,
  type PriceGet,
  type Transport,
} from "./priceFetch";
import type { RequestEvent } from "./fetchProgress";

export interface RunOptions {
  today: string;
  stamp: string;
  /** The byte budget of the regular prices (default: the button's 12 MB). */
  regularBudget?: number;
  /** The `flyer` the note holds (a chain that reads one big document, Lidl: an unchanged one is not downloaded again), and the PDF text reader. */
  known?: KnownDocument;
  pdf?: PdfReader;
  /** The budget of the day for the big download (src/largeBudget.ts); without it the file is not limited here. */
  ledger?: Ledger;
  /** The files the automatic fetch must not download again (src/largeBudget.ts `holdOver`), and whether this run is an automatic one. */
  hold?: Hold;
  auto?: boolean;
  /** The offer region of the market (the hold of a flyer is by region). */
  region?: string;
  /** Awaited before the one big download starts (the other chains of the run first, so that it does not take their bandwidth). */
  beforeDownload?: () => Promise<void>;
  /** Called when a part starts, and, for a big document, when its download starts (with the size the document states, in MB), runs long (`late`) and its reading starts. */
  onStep?: (step: "offers" | "regular" | "held" | "flyer" | "late" | "reading", later?: boolean, mb?: number) => void;
}

const CUTTING = new Set(["limit", "cancelled", "timeout", "offline", "server", "unexpected"]);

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

/** The big download of the run: under the budget of the day when there is a ledger, and reporting when it runs long (`started`: the wait for the other chains is over). */
function binaryOf(
  get: PriceGet,
  options: RunOptions,
  started: () => void,
): GetBinary & { release?(): void; until?(day: string): void } {
  const slow = (): void => options.onStep?.("late");
  const inner: GetBinary & { release?(): void; until?(day: string): void } = options.ledger
    ? budgeted(
        (hooks) => get.binary(undefined, hooks),
        options.ledger,
        slow,
        options.hold,
        options.auto === true,
        options.region,
      )
    : get.binary(undefined, { onSlow: slow });
  const wait = options.beforeDownload;
  if (!wait) return inner;
  // Nothing of the download (not even the record of the day's try) happens before the other chains are done.
  const waited: GetBinary & { release?(): void; until?(day: string): void } = async (address) => {
    await wait();
    started();
    return inner(address);
  };
  if (inner.release) waited.release = () => inner.release?.();
  if (inner.until) waited.until = (day) => inner.until?.(day);
  return waited;
}

/** What a chain with one big document gets beyond `get`: the binary fetch, the PDF reader, the flyer the note knows, and where the read is. */
function extrasOf(chain: ChainSource, get: PriceGet, mark: { cut: boolean }, options: RunOptions): OfferExtras {
  if (!chain.large) return {};
  let size: number | undefined;
  const binary = binaryOf(get, options, () => options.onStep?.("flyer", undefined, size));
  return {
    ...(options.known ? { known: options.known } : {}),
    binary: watchedBinary(binary, mark),
    ...(options.pdf ? { pdf: options.pdf } : {}),
    stage: (stage, mb, until) => {
      if (stage === "done") binary.release?.();
      else if (stage === "download") {
        if (until) binary.until?.(until);
        // While the other chains are still asking, nothing is downloaded yet: the bar says so instead of counting seconds (#697).
        size = mb;
        options.onStep?.(options.beforeDownload ? "held" : "flyer", undefined, mb);
      } else options.onStep?.("reading");
    },
  };
}

/** The guarded fetch of one chain for one run: made once, then given to every store of the chain. */
export const chainGet = (
  chain: ChainSource,
  transport?: Transport,
  pace?: HostPace,
  binaryTransport?: BinaryTransport,
  clock?: Clock,
  gapMs?: number,
  onRequest?: (event: RequestEvent) => void,
): PriceGet =>
  createPriceGet(
    { hosts: chain.hosts, maxBytes: OFFER_BUDGET_BYTES, ...(gapMs !== undefined ? { gapMs } : {}) },
    {
      ...(transport ? { transport } : {}),
      ...(pace ? { pace } : {}),
      ...(binaryTransport ? { binaryTransport } : {}),
      ...(clock ? { clock } : {}),
      ...(onRequest ? { onRequest } : {}),
    },
  );

async function attempt(get: PriceGet, work: () => Promise<ChainOutcome>): Promise<ChainOutcome> {
  try {
    return await work();
  } catch (e) {
    return failedOutcome(e, get.stats().urls);
  }
}

/**
 * The wanted items a regular part really asked: those the chain lists in `asked`, and those with a row (`item`), a miss or a short miss
 * (`later`). An item asked whose answer gave none of these counts as not asked and keeps its remembered miss: no knowledge is lost, and
 * the item is asked again by "Fetch again" or when the miss ends. At Aldi a page that showed an offer price, a miss held back and the
 * second item of a shared product give none of these, so after a cut run they count as not asked (only a forced run is affected).
 */
export function askedOf(wanted: readonly WantedItem[], regular: ChainOutcome): WantedItem[] {
  const keys = new Set([
    ...(regular.asked ?? []),
    ...regular.products.flatMap((p) => (p.item ? [p.item] : [])),
    ...(regular.misses ?? []),
    ...(regular.later ?? []),
  ]);
  return wanted.filter((w) => keys.has(w.key));
}

/** Runs what `plan` says for the chain's market and gives what the chain read. */
export async function runChain(
  chain: ChainSource,
  market: Market | null,
  plan: StorePlan,
  get: PriceGet,
  options: RunOptions,
): Promise<ChainRun> {
  const { today, stamp } = options;
  let offers: ChainOutcome | undefined;
  let offersCut = false;
  let regular: ChainOutcome | undefined;
  // Whether the regular prices follow the offers: the bar then does not estimate the time left from the offers alone.
  const regularFollows = Boolean(chain.fetchRegular && plan.wanted.length);
  if (plan.offers) {
    options.onStep?.("offers", regularFollows);
    const mark = { cut: false };
    const budget = watched(get.budget(OFFER_BUDGET_BYTES), mark);
    const extras = extrasOf(chain, get, mark, options);
    offers = await attempt(get, () => chain.fetchOffers(market, budget, today, extras));
    offersCut = mark.cut;
  }
  const fetchRegular = chain.fetchRegular?.bind(chain);
  // Only a `get` that has ended (a cancel or a timeout, which end the whole `PriceGet`) stops the regular part after offers that were cut
  // (their rows stay, the missing part is a gap). A spent offers budget or a lost connection on the offers page does not: the regular
  // prices have their own budget and their own pages. A refusal, a changed page or an error in the offers void the run: nothing more is asked.
  if (fetchRegular && plan.wanted.length && !get.ended() && (!offers || gaveRows(offers))) {
    options.onStep?.("regular", false);
    const budget = get.budget(options.regularBudget ?? REGULAR_BUDGET_BYTES);
    regular = await attempt(get, () => fetchRegular(market, plan.wanted, budget, today));
    // No connection in the regular part is a gap, the offers stay; a refusal, a changed page or an error there void the run (ADR "Errors").
    if (gaveRows(offers) && regular.status === "offline")
      regular = {
        ...regular,
        status: "partial",
        gap: "connection",
        products: [],
        note: regular.note ?? "regular prices not read",
      };
    // A `partial` regular part (a gap, a spent request limit, a cancel), and any part of a chain that says what it asked (`asked`: REWE,
    // Globus, which asks nothing while its flyer is not this week's), reports only the items it really asked, so that the remembered
    // misses of the others are not erased (#483).
    const wanted = regular.status === "partial" || regular.asked ? askedOf(plan.wanted, regular) : plan.wanted;
    return { chain, market, today, stamp, offers, offersCut, regular, wanted };
  }
  return { chain, market, today, stamp, offers, offersCut, regular, wanted: [] };
}
