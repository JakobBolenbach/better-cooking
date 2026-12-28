// One chain's step of a price fetch run (issue #327, ADR 0012 D1 and D14): what is due for the chain (src/fetchPlan.ts), the region step for a
// Penny market, the chain's read of its one representative market (src/fetchChainRun.ts) and the write of the chain's note through the catalog
// service. A note per store of the beta in the way (not migrated yet) or a note that is not the plugin's is not written. A failure of any part is
// the chain's line, never the run's end. Tested through tests/fetchPricesService.test.ts.

import type { ChainSource, KnownDocument } from "./chains/types";
import type { ChainTarget } from "./chainUse";
import { noteKind } from "./chainNotes";
import { currentCatalog, keptState, mergeRun, worthWriting, type ChainRun, type Merged } from "./fetchMerge";
import { failedOutcome } from "./fetchStatus";
import { planStore } from "./fetchPlan";
import type { FetchHost } from "./fetchPricesService";
import type { StoreProgress } from "./fetchProgress";
import { regionDue, regionStep, type RegionDeps } from "./fetchRegionStep";
import { errorLine, skipped, stampOf, type RunContext } from "./fetchRunContext";
import type { RunEntry } from "./fetchStatus";
import { chainGet, runChain } from "./fetchChainRun";
import { holdOver, ledgerOver } from "./largeBudget";
import { todayIso } from "./parse";
import type { CatalogWrite } from "./priceCatalogService";
import {
  AUTO_REFERENCE_BUDGET_BYTES,
  AUTO_REGULAR_BUDGET_BYTES,
  REFERENCE_BUDGET_BYTES,
  type PriceGet,
} from "./priceFetch";
import { FETCH_GAP_MS } from "./hostPace";
import type { RequestEvent } from "./fetchProgress";
import type { RequestGate } from "./requestGate";

/** What a chain's step needs from the service. */
export interface StepDeps {
  host: FetchHost;
  gate: RequestGate;
  regionDeps: RegionDeps;
  /** Marks the chain's progress step. */
  step: (id: string, step: StoreProgress["step"], later?: boolean, mb?: number) => void;
  /** Counts a request of the chain's guarded fetch (the bar shows the counts). */
  request: (id: string, event: RequestEvent) => void;
  /** The plugin is unloading: nothing more is written. */
  closed: () => boolean;
  /** The user cancelled the run. */
  cancelled: () => boolean;
}

/** The guarded fetch of a chain for this run: made once per chain. */
export function getOf(d: StepDeps, chain: ChainSource, gets: Map<string, PriceGet>): PriceGet {
  let get = gets.get(chain.id);
  if (!get) {
    get = chainGet(chain, d.host.transport, d.gate.pace, d.host.binaryTransport, undefined, FETCH_GAP_MS, (e) =>
      d.request(chain.id, e),
    );
    gets.set(chain.id, get);
    if (d.cancelled()) get.cancel();
  }
  return get;
}

/** The line for a write that did not happen, or undefined when it did. */
function notWritten(written: CatalogWrite, name: string): RunEntry | undefined {
  if (written === "foreign") return skipped(name, "foreign");
  if (written === "old") return skipped(name, "migrate");
  return undefined;
}

/** Writes the note of a chain for a run (through the catalog service) and gives the line for the summary. */
export async function commitChain(d: StepDeps, target: ChainTarget, note: string, own: ChainRun): Promise<RunEntry> {
  const appPrices = d.host.shopSettings?.().includeAppOnly;
  const run: ChainRun = {
    ...own,
    ...(target.found?.length ? { found: target.found } : {}),
    ...(appPrices === false ? { appPrices } : {}),
  };
  let merged: Merged = mergeRun(note, run);
  if (!d.closed() && worthWriting(run)) {
    const written: CatalogWrite = await d.host.catalogs.update(run.chain, (before) => {
      merged = mergeRun(before, run);
      return merged.catalog;
    });
    const refused = notWritten(written, target.name);
    if (refused) return refused;
    if (written === "failed") {
      // The note could not be written: the line says so as an error, and what it says about the earlier prices comes from the note as it was.
      const prev = currentCatalog(note, run.chain, run.market);
      const had = (prev?.offers.length ?? 0) + (prev?.regular.length ?? 0) > 0;
      const { why: _why, ...rest } = merged.entry;
      return {
        ...rest,
        ...keptState(true, had, prev, run.today, run.appPrices),
        name: target.name,
        outcome: { status: "error", products: [], urls: [] },
      };
    }
  }
  return { ...merged.entry, name: target.name };
}

/** Why a chain in use is not fetched, or undefined when it can be. */
function notReady(target: ChainTarget, note: string, ctx: RunContext): RunEntry | undefined {
  if (target.status === "unknown") return skipped(target.name, "unavailable");
  if (target.status === "noMarket") return skipped(target.name, "noMarket");
  if (target.status === "marketGone") return skipped(target.name, "marketGone");
  const kind = noteKind(note);
  if (kind === "foreign") return skipped(target.name, "foreign");
  // A note per store of the beta in the folder (also the one at this chain's own path): nothing is written until the migration ran.
  if (kind === "old" || ctx.migrate.has(target.id)) return skipped(target.name, "migrate");
  return undefined;
}

/** The byte budget of the regular prices: the reference target has its own, smaller one (ADR 0012 D9), the others 4 MB automatically and 12 MB on the button. */
function regularBudgetOf(target: ChainTarget, ctx: RunContext): number | undefined {
  if (target.reference) return ctx.auto ? AUTO_REFERENCE_BUDGET_BYTES : REFERENCE_BUDGET_BYTES;
  return ctx.auto ? AUTO_REGULAR_BUDGET_BYTES : undefined;
}

/** One chain: the line for the summary. A failure of any part of it is that chain's line, never the run's end. */
export async function fetchChain(d: StepDeps, target: ChainTarget, note: string, ctx: RunContext): Promise<RunEntry> {
  const refused = notReady(target, note, ctx);
  if (refused) return refused;
  const chain = target.chain!;
  const afterOthers = ctx.afterOthers;
  // Set just before the note is written: an error after that is not a failed attempt, the chain is finished.
  let committing = false;
  const now = (d.host.now ?? (() => new Date()))();
  const today = todayIso(now);
  const stamp = stampOf(now);
  try {
    const get = getOf(d, chain, ctx.gets);
    const options = {
      force: ctx.force,
      choices: ctx.choices,
      store: target.name,
      ...(target.reference ? { regularOnly: true } : {}),
    };
    // A target that is only chain-wide (rule 3, no used stop) gets its offers, not the regular part: that sends the list items to the chain.
    const wanted = target.reference ? ctx.referenceWanted : target.wide ? [] : ctx.wanted;
    let market = target.market;
    let plan = planStore(chain, currentCatalog(note, chain, market), wanted, today, options);
    // What the note says about the chain's document: a document the note holds, or read before and not accepted, is not downloaded again, "fetch again" included
    // (another parser version reads it anew): a week's flyer is downloaded once (ADR 0012 D13).
    const here = currentCatalog(note, chain, market);
    const known: KnownDocument = {
      ...(here?.header.flyer ? { flyer: here.header.flyer } : {}),
      ...(here?.header.tried ? { tried: here.header.tried } : {}),
      offers: here?.offers.length ?? 0,
    };
    // After a cancel or a timeout of this chain nothing more is sent: no attempt is recorded for a chain that was never asked.
    if (get.ended() && (plan.offers || plan.wanted.length > 0)) return skipped(target.name, "cancelled");
    // The region is looked up only when offers are to be read, and not when this week's region is known (a fetch of this week, or a search).
    let seen: Pick<ChainRun, "unlisted" | "listed"> = {};
    if (plan.offers && regionDue(chain, market, note, today, d.host.confirmedRegions)) {
      const step = await regionStep(d.regionDeps, target, note, ctx, { chain, today, stamp }, get);
      if ("entry" in step) return step.entry;
      market = step.market;
      seen = {
        ...(step.unlisted.length ? { unlisted: step.unlisted } : {}),
        ...(step.listed.length ? { listed: step.listed } : {}),
      };
      plan = planStore(chain, currentCatalog(note, chain, market), wanted, today, options);
    }
    if (!plan.offers && plan.wanted.length === 0) {
      return {
        name: target.name,
        outcome: { status: "ok", products: [], urls: [] },
        offers: 0,
        regular: 0,
        nothingDue: true,
      };
    }
    const run = await runChain(chain, market, plan, get, {
      today,
      stamp,
      ...(regularBudgetOf(target, ctx) !== undefined ? { regularBudget: regularBudgetOf(target, ctx) } : {}),
      known,
      pdf: ctx.pdf,
      ...(chain.large
        ? {
            ledger: ledgerOver(d.host.largeTries, today),
            hold: holdOver(d.host.largeHold),
            auto: ctx.auto,
            region: market?.region ?? "",
            ...(afterOthers ? { beforeDownload: () => afterOthers } : {}),
          }
        : {}),
      onStep: (step, later, mb) => d.step(target.id, step, later, mb),
    });
    committing = true;
    return await commitChain(d, target, note, {
      ...run,
      ...seen,
      ...(target.reference ? { reference: true as const } : {}),
    });
  } catch (e) {
    return committing ? errorLine(target.name) : recordFailure(d, target, note, e, ctx);
  }
}

/**
 * A failure of the chain's own step before its note was written (a code error, not a failed request): the attempt is recorded in the note like any failed
 * attempt (result `error` and its `error:` cause), so that the line and the note say the same; this holds also when the error came before the first request,
 * as the attempt of the day is recorded then too. Only for a chain that is ready and was not cancelled (not for a migration in the way, a missing market, a
 * note that is not ours); if even the record fails, the line stands alone.
 */
export async function recordFailure(
  d: StepDeps,
  target: ChainTarget,
  note: string,
  error: unknown,
  ctx: RunContext,
): Promise<RunEntry> {
  const chain = target.chain;
  if (!chain || d.closed() || d.cancelled() || notReady(target, note, ctx)) return errorLine(target.name);
  try {
    const now = (d.host.now ?? (() => new Date()))();
    const run: ChainRun = {
      chain,
      market: target.market,
      today: todayIso(now),
      stamp: stampOf(now),
      offers: failedOutcome(error, []),
      offersCut: false,
      wanted: [],
      ...(target.reference ? { reference: true as const } : {}),
    };
    return await commitChain(d, target, note, run);
  } catch {
    return errorLine(target.name);
  }
}
