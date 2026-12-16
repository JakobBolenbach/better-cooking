// REWE and EDEKA under "Ketten durchsuchen" (#645, owner decision 16.12.2026, #661): plain ticks like the other chains, both at once. They have no list of their markets, so the search
// asks their market search; there is no confirmation per tick: the tap on the search is the consent, and one short note above the button says what goes where (`searchNote`). The tick
// stays on the device (`LOCAL_KEYS.nearOwnChains`, an object `{ rewe: true, edeka: false }`: a key means the user ticked or unticked it here; a row of the chain in the note syncs
// across devices and may be a `no` or `hand:` row, so it counts for nothing). A chain without a stored key starts unticked. Pure. Tests: tests/nearOwn.test.ts.

import { RADIUS_CHAINS } from "./chains";
import type { ChainId } from "./chains/types";
import type { Key } from "./i18n";

/** The chains that start unticked and whose tick this device remembers: the ones without a list of their markets. */
export const ASKED_CHAINS: readonly ChainId[] = ["rewe", "edeka"];

/** What this device remembers: per chain of `ASKED_CHAINS`, whether it is ticked. */
export type OwnState = Partial<Record<ChainId, boolean>>;

const isAsked = (id: ChainId): boolean => ASKED_CHAINS.includes(id);

/** The stored value as a state: only own properties of `ASKED_CHAINS` whose value is a boolean count; anything else is an empty state. */
export function storedOwn(value: unknown): OwnState {
  const out: OwnState = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const c of RADIUS_CHAINS) {
    const v: unknown = Object.prototype.hasOwnProperty.call(value, c.id)
      ? (value as Record<string, unknown>)[c.id]
      : undefined;
    if (isAsked(c.id) && typeof v === "boolean") out[c.id] = v;
  }
  return out;
}

/** The state with one chain's tick set (a chain that is not remembered is left out). */
export const withOwn = (state: OwnState, id: ChainId, on: boolean): OwnState =>
  storedOwn({ ...state, ...(isAsked(id) ? { [id]: on } : {}) });

/** Does the tick of this chain stay on the device? */
export const remembered = isAsked;

/** The chains ticked when the page opens: every chain with a list, and REWE and EDEKA only where this device left them ticked. */
export const startTicked = (state: OwnState): ChainId[] =>
  RADIUS_CHAINS.map((c) => c.id).filter((id) => (isAsked(id) ? state[id] === true : true));

/**
 * The note above the search button (the tap is the consent): nothing while neither REWE nor EDEKA is ticked, else what goes where (one sentence for the one chain,
 * one for both) and, for EDEKA, that its terms forbid automated reading.
 */
export function searchNote(ticked: readonly ChainId[]): Key[] {
  const rewe = ticked.includes("rewe");
  const edeka = ticked.includes("edeka");
  if (!rewe && !edeka) return [];
  const sent: Key = rewe && edeka ? "nearNoteBoth" : rewe ? "nearNoteRewe" : "nearNoteEdeka";
  return edeka ? [sent, "nearNoteTermsEdeka"] : [sent];
}
