// REWE and EDEKA under "Ketten durchsuchen" (owner decision 15.12.2026, #645): both carry a note on the user's own responsibility (EDEKA's terms forbid automated reading, REWE has
// not agreed, ADR 0012 "Amended 05.12.2026", ADR 0018), so a tick needs a confirmation before it holds, once per device (`LOCAL_KEYS.nearOwnChains`). Which chains start ticked: the
// ones without such a note, and a chain with a note only for a user who confirmed it before (the stored list) or already has a row of that chain in the stops table (picking the
// market in the former block was the confirmation); nothing is written to find this out. Pure. Tests: tests/nearOwn.test.ts.

import { RADIUS_CHAINS } from "./chains";
import type { ChainId } from "./chains/types";
import type { Key } from "./i18n";

/** The chains whose tick needs the confirmation, with the key of their note. */
export const OWN_NOTES: Readonly<Partial<Record<ChainId, Key>>> = { edeka: "edekaInfo", rewe: "reweInfo" };

/** Does the chain's tick need the confirmation? */
export const needsConfirm = (id: ChainId): boolean => id in OWN_NOTES;

/** The chains stored as confirmed on this device; anything that is not a list of known chain ids with a note counts as none. */
export function storedOwn(value: unknown): ChainId[] {
  if (!Array.isArray(value)) return [];
  return RADIUS_CHAINS.map((c) => c.id).filter((id) => needsConfirm(id) && value.includes(id));
}

/** The stored list with one chain added (each once, in the order of the chain list). */
export const withOwn = (stored: readonly ChainId[], id: ChainId): ChainId[] =>
  storedOwn([...stored, ...(needsConfirm(id) ? [id] : [])]);

/** Is a tick on this chain held without asking? Not when it has a note and is neither confirmed nor has a row in the stops table. */
export const holdsWithoutAsking = (
  id: ChainId,
  confirmed: readonly ChainId[],
  rowChains: readonly (string | undefined)[],
): boolean => !needsConfirm(id) || confirmed.includes(id) || rowChains.includes(id);

/** The chains ticked when the page opens: every chain without a note, and a chain with one only if it is confirmed or the stops table has a row of it. */
export const startTicked = (confirmed: readonly ChainId[], rowChains: readonly (string | undefined)[]): ChainId[] =>
  RADIUS_CHAINS.map((c) => c.id).filter((id) => holdsWithoutAsking(id, confirmed, rowChains));
