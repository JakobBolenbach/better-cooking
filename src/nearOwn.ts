// REWE and EDEKA under "Ketten durchsuchen" (owner decision 15.12.2026, #645): both carry a note on the user's own responsibility (EDEKA's terms forbid automated reading, REWE has
// not agreed, ADR 0012 "Amended 05.12.2026", ADR 0018), so a tick needs a confirmation before it holds, once per device. Engineer choice: the state is per device and nothing else
// counts (a row of the chain in the note syncs across devices and may be a `no` or `hand:` row, so it is no consent); both a tick and an untick are remembered on the device
// (`LOCAL_KEYS.nearOwnChains`, an object `{ rewe: true, edeka: false }`: a key means "confirmed here", its value is the tick). A chain without a stored key starts unticked. Pure. Tests: tests/nearOwn.test.ts.

import { RADIUS_CHAINS } from "./chains";
import type { ChainId } from "./chains/types";
import type { Key } from "./i18n";

/** The chains whose tick needs the confirmation, with the key of their note. */
export const OWN_NOTES: Readonly<Partial<Record<ChainId, Key>>> = { edeka: "edekaInfo", rewe: "reweInfo" };
/** What the search sends to the chain and what the price fetch then does with the markets found, said at the moment of the tick (the consent covers it). */
export const OWN_SENT: Readonly<Partial<Record<ChainId, readonly Key[]>>> = {
  edeka: ["nearOwnSentEdeka", "nearOwnPricesEdeka"],
  rewe: ["nearOwnSentRewe", "nearOwnPricesRewe"],
};

/** What this device remembers: per chain with a note, whether it is ticked; a chain that is not a key was never confirmed here. */
export type OwnState = Partial<Record<ChainId, boolean>>;

/** Does the chain's tick need the confirmation? */
export const needsConfirm = (id: ChainId): boolean => id in OWN_NOTES;

/** The stored value as a state: only own properties of the chains with a note whose value is a boolean count; anything else is an empty state. */
export function storedOwn(value: unknown): OwnState {
  const out: OwnState = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const c of RADIUS_CHAINS) {
    const v: unknown = Object.prototype.hasOwnProperty.call(value, c.id)
      ? (value as Record<string, unknown>)[c.id]
      : undefined;
    if (needsConfirm(c.id) && typeof v === "boolean") out[c.id] = v;
  }
  return out;
}

/** The state with one chain's tick set (a chain without a note is not kept). */
export const withOwn = (state: OwnState, id: ChainId, on: boolean): OwnState =>
  storedOwn({ ...state, ...(needsConfirm(id) ? { [id]: on } : {}) });

/** Is a tick on this chain held without asking? Only a chain without a note, or one this device confirmed. */
export const holdsWithoutAsking = (id: ChainId, state: OwnState): boolean => !needsConfirm(id) || id in state;

/** The chains ticked when the page opens: every chain without a note, and a chain with one only where this device left it ticked. */
export const startTicked = (state: OwnState): ChainId[] =>
  RADIUS_CHAINS.map((c) => c.id).filter((id) => (needsConfirm(id) ? state[id] === true : true));
