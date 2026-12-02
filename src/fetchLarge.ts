// Which stores a run touches (issue #238, ADR 0012 "fetched prices", D13): the stores of a chain with one big download (Lidl's flyer PDF, about 70 MB;
// `ChainSource.large`) are fetched only by a run that the user started with the button that names the size, and by no other: not by "Fetch prices" and
// never by an automatic fetch, on a phone or on a computer. That run is bound to exactly one store, the one whose state is due (or again) and whose size the
// question named (`RunRequest.large` is its id); the stores of the same offer region read the same flyer and are written by the same download, but only
// when they are not current. A store whose state is current is never fetched, forced or not. Pure, no Obsidian. Tests: tests/fetchLarge.test.ts.

import { chainOf } from "./chains";
import type { ChainSource } from "./chains/types";
import { offersFresh, targetOf } from "./fetchPlan";
import { parseCatalog } from "./priceCatalog";
import type { StoreInfo } from "./storesNote";

/** Does the store's chain read one big download? */
export const isLarge = (store: Pick<StoreInfo, "chain">): boolean => chainOf(store.chain)?.large !== undefined;

/** Where a store with a big document stands this week. */
export type LargeState = "due" | "current" | "again" | "today";

/**
 * The state of a store's flyer. The week of the flyer the note tried (same parser) is read from its slug, and today must lie inside it (the Sunday that
 * follows a flyer's week does not extend it: no new flyer is listed then, a download would find none). A flyer that was read and gave nothing usable is
 * `today` only when a body really arrived today (`bodyToday`, from the day's record of this device); after a transfer without a body the one repeat that
 * is allowed is `again`.
 */
export function largeStateOf(
  text: string | undefined,
  chain: ChainSource,
  today: string,
  bodyToday: boolean,
): LargeState {
  const read = text?.trim() ? parseCatalog(text) : undefined;
  if (!read?.ok) return "due";
  const h = read.catalog.header;
  const parser = `@${chain.parser}`;
  const slug = h.tried?.endsWith(parser) ? h.tried.slice(0, -parser.length) : undefined;
  const week = slug ? chain.large?.weekOf?.(slug) : undefined;
  if (slug && week && week.from <= today && today <= week.until) {
    if (h.flyer === slug && read.catalog.offers.length > 0) return "current";
    return h.attempt?.day === today && bodyToday ? "today" : "again";
  }
  return offersFresh(h, today) ? "current" : "due";
}

/** The offer region a store's flyer is for: the chain and the market's region, so that stores that share a flyer share the key. */
function flyerKey(store: StoreInfo): string {
  const t = targetOf(store);
  return t?.kind === "ready" ? `${t.chain.id}|${t.market?.region ?? ""}` : "";
}

/**
 * The stores a run with this request touches. Without `large` all the stores that are not big-download ones. With `large` (a store id): that store, and
 * the stores of the same flyer that are not current (`stateOf`); nothing when the store is unknown, no big-download one, or current itself.
 */
export function storesForRun<T extends StoreInfo>(
  stores: readonly T[],
  large: string | undefined,
  stateOf: (store: T) => LargeState | undefined = () => undefined,
): T[] {
  if (large === undefined) return stores.filter((s) => !isLarge(s));
  const target = stores.find((s) => s.id === large && isLarge(s));
  if (!target || stateOf(target) === "current") return [];
  const key = flyerKey(target);
  return stores.filter((s) => s === target || (isLarge(s) && flyerKey(s) === key && stateOf(s) !== "current"));
}
