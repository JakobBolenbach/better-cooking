// The region step of a price fetch (issue #238, ADR 0012 "Markets", D1 and D14): before the offers of a Penny market are read, the market is
// looked up in the chain's market list (src/fetchRegion.ts). The chain's markets that qualify are tried in order (src/chainUse.ts): one that is
// not in the list is recorded as `unlisted` in the chain note and the next one is tried in the same run; only when none is left the chain is
// skipped. The region of the market that is used is kept in the chain note's header (and so read by `regionTrusted`), not in the Stores note.
// Split out of src/fetchPricesService.ts; the service passes what it owns (the confirmations of the session, the progress step and the write of
// the chain's note). Tested through tests/fetchPricesService.test.ts.

import type { ChainOutcome, ChainSource, Get, Market } from "./chains/types";
import type { ChainTarget } from "./chainUse";
import { previousCatalog, type ChainRun } from "./fetchMerge";
import { needsRegionCheck } from "./fetchPlan";
import { checkRegion, regionTrusted } from "./fetchRegion";
import { failedOutcome, type RunEntry } from "./fetchStatus";
import type { RunContext } from "./fetchRunContext";
import type { RegionConfirmations } from "./regionConfirmed";
import { OFFER_BUDGET_BYTES, type PriceGet } from "./priceFetch";

/** What the region step needs from the service. */
export interface RegionDeps {
  confirmedRegions?: RegionConfirmations;
  /** Marks the chain's progress step. */
  step: (id: string, step: "offers") => void;
  /** Writes the note of a chain for a run and gives the line for the summary. */
  commit: (target: ChainTarget, note: string, run: ChainRun) => Promise<RunEntry>;
}

/** Does the market's region have to be read from the chain's list before offers are fetched? */
export function regionDue(
  chain: ChainSource,
  market: Market | null,
  note: string,
  today: string,
  confirmed: RegionConfirmations | undefined,
): boolean {
  if (!market || !needsRegionCheck(chain)) return false;
  return !regionTrusted(previousCatalog(note), market, today) && !confirmed?.has(market, today);
}

/** The market list of a chain, with a byte budget of its own, read once per run. */
function listGet(chain: ChainSource, get: PriceGet, ctx: RunContext): Get {
  let own = ctx.listGets.get(chain.id);
  if (!own) {
    const budget = get.budget(OFFER_BUDGET_BYTES);
    own = (address, options) => {
      const key = `${chain.id}|${address}`;
      let answer = ctx.lists.get(key);
      if (!answer) {
        answer = budget(address, options);
        ctx.lists.set(key, answer);
      }
      return answer;
    };
    ctx.listGets.set(chain.id, own);
  }
  return own;
}

/** What the chain's list said about one market: the market to use (with its region), that it is gone, or that the list could not be read. */
type Checked = { market: Market } | { failed: ChainOutcome } | { gone: true };

/**
 * One market looked up in the chain's list. A Penny region is accepted only from the market list (src/fetchRegion.ts); another region there is
 * used (the chain note keeps it after the run) and the market is remembered as confirmed for the week (also when the fetch fails afterwards).
 * `gone`: the market is not in the list. `failed`: the list was refused or could not be read, recorded like a failed fetch.
 */
async function checked(
  d: RegionDeps,
  target: ChainTarget,
  chain: ChainSource,
  market: Market,
  get: PriceGet,
  ctx: RunContext,
): Promise<Checked> {
  d.step(target.id, "offers");
  try {
    const r = await checkRegion(chain, market, listGet(chain, get, ctx));
    if (r.kind === "unknown") return { gone: true };
    return { market: r.market };
  } catch (e) {
    return { failed: failedOutcome(e, get.stats().urls) };
  }
}

/** The result of the region step: the market to fetch for (with the markets found gone and found again on the way), or the line of a chain that is not fetched. */
export type RegionPick = { market: Market; unlisted: string[]; listed: string[] } | { entry: RunEntry };

/**
 * The region step before offers: tries the markets that qualify in order, until one is in the chain's list. A market that is gone is recorded
 * (`unlisted`, the day) and the next is tried; a market the note listed as unlisted that is found again leaves the list (`listed`). When every
 * market is gone the chain's note records that and the line says "market no longer listed, skipped"; a list that cannot be read is recorded
 * like a failed fetch. The memory of the session (a market gone earlier today) is skipped without reading the list again; "Fetch again" ignores it.
 */
export async function regionStep(
  d: RegionDeps,
  target: ChainTarget,
  note: string,
  ctx: RunContext,
  at: { chain: ChainSource; today: string; stamp: string },
  get: PriceGet,
): Promise<RegionPick> {
  const known = new Set((previousCatalog(note)?.header.unlisted ?? []).map((u) => u.id));
  const gone: string[] = [];
  for (const market of target.candidates) {
    if (!ctx.force && d.confirmedRegions?.isGone(market, at.today)) {
      gone.push(market.id);
      continue;
    }
    const c = await checked(d, target, at.chain, market, get, ctx);
    if ("gone" in c) {
      d.confirmedRegions?.markGone(market, at.today);
      gone.push(market.id);
      continue;
    }
    if ("failed" in c) {
      const run: ChainRun = { ...at, market, wanted: [], offers: c.failed, ...(gone.length ? { unlisted: gone } : {}) };
      return { entry: await d.commit(target, note, run) };
    }
    d.confirmedRegions?.mark(c.market, at.today);
    return { market: c.market, unlisted: gone, listed: known.has(market.id) ? [market.id] : [] };
  }
  const run: ChainRun = { ...at, market: target.candidates[0] ?? null, wanted: [], unlisted: gone, unlistedAll: true };
  const entry = await d.commit(target, note, run);
  return { entry: entry.skipped ? entry : { ...entry, skipped: "marketGone" } };
}
