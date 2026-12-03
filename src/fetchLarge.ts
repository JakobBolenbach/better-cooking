// Which chains a run touches (issue #238, ADR 0012 "fetched prices", D13, D1): a chain with one big download (Lidl's flyer PDF, about 70 MB;
// `ChainSource.large`) is fetched only by a run that the user started with the button that names the size, and by no other: not by "Fetch prices" and
// never by an automatic fetch, on a phone or on a computer. That run is bound to exactly one chain, the one whose state is due (or again) and whose
// size the question named (`RunRequest.large` is the chain's id). A chain has one representative market and so one offer region and one flyer
// (prices per chain), so there are no sibling stores that share a download. A chain whose state is current is never fetched, forced or not. Pure, no
// Obsidian. Tests: tests/fetchLarge.test.ts.

import type { ChainSource, Market } from "./chains/types";
import type { ChainTarget } from "./chainUse";
import { offersFresh } from "./fetchPlan";
import { closedToday, type LargeTries } from "./largeBudget";
import { parseCatalog } from "./priceCatalog";

/** Does the chain read one big download? */
export const isLarge = (target: Pick<ChainTarget, "chain">): boolean => target.chain?.large !== undefined;

/** Where a chain with a big document stands this week. */
export type LargeState = "due" | "current" | "again" | "today";

/**
 * The state of a chain's flyer for the representative market (its offer region). The week of the flyer the note tried (same parser) is read from its slug, and today must lie inside it (the Sunday that
 * follows a flyer's week does not extend it: no new flyer is listed then, a download would find none). A flyer that was read and gave nothing usable is
 * `today` only when today's record of this device closes the file (`closedToday`: the day is spent for the file: a body, a refusal, a body over the cap or two transfers without an answer); after a transfer without any answer the one repeat that
 * is allowed is `again`.
 */
export function largeStateOf(
  text: string | undefined,
  chain: ChainSource,
  today: string,
  closedToday: boolean,
  market: Market | null = null,
): LargeState {
  const read = text?.trim() ? parseCatalog(text) : undefined;
  if (!read?.ok) return "due";
  const h = read.catalog.header;
  // The note holds the flyer of another offer region (the representative market of the chain changed): it says nothing about this region's.
  if (market && (h.region ?? "") !== (market.region ?? "")) return "due";
  const parser = `@${chain.parser}`;
  const slug = h.tried?.endsWith(parser) ? h.tried.slice(0, -parser.length) : undefined;
  const week = slug ? chain.large?.weekOf?.(slug) : undefined;
  if (slug && week && week.from <= today && today <= week.until) {
    if (h.flyer === slug && read.catalog.offers.length > 0) return "current";
    return h.attempt?.day === today && closedToday ? "today" : "again";
  }
  if (offersFresh(h, today)) return "current";
  // No flyer of the week is remembered (the first try ended in a refusal or over the cap, so nothing was read): today's closed file is still no reason for another tap.
  return h.attempt?.day === today && closedToday ? "today" : "due";
}

/**
 * The chains a run with this request touches. Without `large` all the chains that are not big-download ones. With `large` (a chain id): that
 * chain; nothing when it is unknown, no big-download one, or current (`stateOf`).
 */
export function targetsForRun<T extends ChainTarget>(
  targets: readonly T[],
  large: string | undefined,
  stateOf: (target: T) => LargeState | undefined = () => undefined,
): T[] {
  if (large === undefined) return targets.filter((t) => !isLarge(t));
  const target = targets.find((t) => t.id === large && isLarge(t));
  return !target || stateOf(target) === "current" ? [] : [target];
}

/** How the big-download chains stand today (by the notes and the day's record `tries`), for choosing the chain of one run. */
export const largeStatesOf =
  (texts: Record<string, string>, tries: LargeTries, day: string) =>
  (t: ChainTarget): LargeState | undefined =>
    t.chain?.large ? largeStateOf(texts[t.id], t.chain, day, closedToday(tries, day), t.market) : undefined;
