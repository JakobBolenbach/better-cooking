// REWE and EDEKA under "Ketten durchsuchen" (#645, owner decision 16.12.2026, #661): plain ticks like the other chains, both at once. They have no list of their markets, so the search
// asks their market search; there is no confirmation per tick: the tap on the search is the consent, and one short note above the button says what goes where (`searchNote`). The tick
// stays on the device (`LOCAL_KEYS.nearOwnChains`, an object `{ rewe: true, edeka: false }`: a key means the user ticked or unticked it here; a row of the chain in the note syncs
// across devices and may be a `no` or `hand:` row, so it counts for nothing). A chain without a stored key starts unticked. Pure. Tests: tests/nearOwn.test.ts.

import { RADIUS_CHAINS } from "./chains";
import type { ChainId } from "./chains/types";
import type { Key } from "./i18n";

/** The chains without a list of their markets, found by their market search with the postcode (REWE, EDEKA): they start unticked and this device remembers their tick. */
export const MARKET_SEARCH_CHAINS: readonly ChainId[] = ["rewe", "edeka"];

/** Is this chain found by its market search? */
export const isMarketSearch = (id: ChainId): boolean => MARKET_SEARCH_CHAINS.includes(id);

/** What this device remembers: per chain of `MARKET_SEARCH_CHAINS`, whether it is ticked. */
export type OwnState = Partial<Record<ChainId, boolean>>;

/** The stored value as a state: only own properties of `MARKET_SEARCH_CHAINS` whose value is a boolean count; anything else is an empty state. */
export function storedOwn(value: unknown): OwnState {
  const out: OwnState = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const c of RADIUS_CHAINS) {
    const v: unknown = Object.prototype.hasOwnProperty.call(value, c.id)
      ? (value as Record<string, unknown>)[c.id]
      : undefined;
    if (isMarketSearch(c.id) && typeof v === "boolean") out[c.id] = v;
  }
  return out;
}

/** The state with one chain's tick set (a chain that is not remembered is left out). */
export const withOwn = (state: OwnState, id: ChainId, on: boolean): OwnState =>
  storedOwn({ ...state, ...(isMarketSearch(id) ? { [id]: on } : {}) });

/** The chains ticked when the page opens: every chain with a list, and REWE and EDEKA only where this device left them ticked. */
export const startTicked = (state: OwnState): ChainId[] =>
  RADIUS_CHAINS.map((c) => c.id).filter((id) => (isMarketSearch(id) ? state[id] === true : true));

/** The three parts of the note above the search button, per case: what the search sends, what the price fetch then does with the markets found, and the risk. */
const NOTE: Record<"rewe" | "edeka" | "both", readonly [Key, Key, Key]> = {
  rewe: ["nearNoteSentRewe", "nearNoteFetchRewe", "nearNoteRiskRewe"],
  edeka: ["nearNoteSentEdeka", "nearNoteFetchEdeka", "nearNoteRiskEdeka"],
  both: ["nearNoteSentBoth", "nearNoteFetchBoth", "nearNoteRiskBoth"],
};

/**
 * The note above the search button (the tap is the consent): nothing while neither REWE nor EDEKA is ticked, else one short note with what the search sends, what the
 * price fetch then sends or reads (the notice of the fetch is not shown again) and the risk the user takes; common parts are combined when both are ticked.
 */
export function searchNote(ticked: readonly ChainId[]): Key[] {
  const rewe = ticked.includes("rewe");
  const edeka = ticked.includes("edeka");
  if (!rewe && !edeka) return [];
  return [...NOTE[rewe && edeka ? "both" : rewe ? "rewe" : "edeka"]];
}
