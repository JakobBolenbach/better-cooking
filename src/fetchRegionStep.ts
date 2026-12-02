// The region step of a price fetch (issue #238, ADR 0012 "Markets"): before the offers of a Penny market are read, the market is looked up in
// the chain's market list (src/fetchRegion.ts). Split out of src/fetchPricesService.ts; the service passes what it owns (the confirmations of
// the session, the edit of the Stores note, the progress step and the write of a store's note). Tested through tests/fetchPricesService.test.ts.

import type { ChainOutcome, ChainSource, Get, Market } from "./chains/types";
import { currentCatalog, previousCatalog, type StoreRun } from "./fetchMerge";
import { needsRegionCheck, pausedUntil } from "./fetchPlan";
import { checkRegion, regionTrusted } from "./fetchRegion";
import { failedOutcome, type RunEntry } from "./fetchStatus";
import { skipped, type RunContext } from "./fetchRunContext";
import type { RegionConfirmations } from "./regionConfirmed";
import { OFFER_BUDGET_BYTES, type PriceGet } from "./priceFetch";
import type { StoresEdit } from "./storesEdit";
import type { StoreInfo } from "./storesNote";

/** What the region step needs from the service. */
export interface RegionDeps {
  confirmedRegions?: RegionConfirmations;
  editStores?: (edit: StoresEdit) => Promise<unknown>;
  /** Marks the store's progress step. */
  step: (id: string, step: "offers") => void;
  /** Writes the note of a store for a run and gives the line for the summary. */
  commit: (store: StoreInfo, note: string, ctx: RunContext, run: StoreRun) => Promise<RunEntry>;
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

/** The market list of a chain, with a byte budget of its own, read once per run however many stores of the chain there are. */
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

type Checked =
  { market: Market | null } | { entry: RunEntry } | { failed: ChainOutcome } | { gone: true } | { noPostcode: true };

/**
 * The market to fetch for. A Penny region is accepted only from the market list (src/fetchRegion.ts); another region there is used and
 * written to the Stores note, and the market is remembered as confirmed for the week (also when the fetch fails afterwards). `gone`: the
 * market is not in the list: recorded as the attempt with the result `unlisted`, shown as "market not found in the chain's list any more" (remove the store, add a market with "Find stores"), and not looked
 * up again today (`entry`: the same, already recorded). `noPostcode`: the label has no postcode, nothing was asked, no attempt is recorded.
 * `failed`: the list was refused or could not be read, recorded like a failed fetch.
 */
async function checkedMarket(
  d: RegionDeps,
  store: StoreInfo,
  chain: ChainSource,
  market: Market | null,
  get: PriceGet,
  ctx: RunContext,
  today: string,
): Promise<Checked> {
  if (!market) return { market };
  // Not in the list earlier today: the attempt is in the note, and the 4 MB list is not read again on every tap (only "Fetch again" does).
  if (!ctx.force && d.confirmedRegions?.isGone(market, today)) return { entry: skipped(store.name, "marketGone") };
  d.step(store.id, "offers");
  try {
    const r = await checkRegion(chain, market, listGet(chain, get, ctx));
    if (r.kind === "noPostcode") return { noPostcode: true };
    if (r.kind === "unknown") {
      d.confirmedRegions?.markGone(market, today);
      return { gone: true };
    }
    const fresh = r.market;
    d.confirmedRegions?.mark(fresh, today);
    if (r.kind === "changed" && fresh.region)
      await d.editStores?.({
        kind: "marketRegion",
        name: store.name,
        id: fresh.id,
        region: fresh.region,
        ...(fresh.nextRegion ? { nextRegion: fresh.nextRegion } : {}),
      });
    return { market: fresh };
  } catch (e) {
    return { failed: failedOutcome(e, get.stats().urls) };
  }
}

/** Is the market's last attempt `unlisted` and its 7-day pause still on? */
function unlistedPause(note: string, chain: ChainSource, market: Market, today: string): boolean {
  const header = currentCatalog(note, chain, market)?.header;
  return header?.attempt?.result === "unlisted" && !!pausedUntil(header, today);
}

/** The region step before offers: the market to fetch for, or the line of a store that is not fetched (its attempt is recorded where it counts). */
export async function regionStep(
  d: RegionDeps,
  store: StoreInfo,
  note: string,
  ctx: RunContext,
  at: { chain: ChainSource; market: Market | null; today: string; stamp: string },
  get: PriceGet,
): Promise<{ market: Market | null } | { entry: RunEntry }> {
  // A tap that does not force skips a market that is not in the list while the pause of its `unlisted` attempt lasts: the list is read again
  // only by "Fetch again" (or by the first try after the pause).
  if (!ctx.force && at.market && unlistedPause(note, at.chain, at.market, at.today))
    return { entry: skipped(store.name, "marketGone") };
  const checked = await checkedMarket(d, store, at.chain, at.market, get, ctx, at.today);
  if ("market" in checked || "entry" in checked) return checked;
  if ("noPostcode" in checked) return { entry: skipped(store.name, "noPostcode") };
  const run: StoreRun = {
    ...at,
    wanted: [],
    ...("gone" in checked ? { unlisted: true } : { offers: checked.failed }),
  };
  const entry = await d.commit(store, note, ctx, run);
  return { entry: "gone" in checked && !entry.skipped ? { ...entry, skipped: "marketGone" } : entry };
}
