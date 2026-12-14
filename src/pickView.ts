// The market block of "Where do you shop?" for a chain that has no list of its markets (EDEKA, ADR 0012 "Amended 05.12.2026"; REWE, ADR 0018), the logic without Preact: what the
// field starts with, what a search that did not find markets says, and the edit that adds the market the user picked. Pure. Tested in tests/pickView.test.ts.

import { postcodeOf } from "./chainCandidates";
import type { Market } from "./chains/types";
import { addStoreEdit, isAdded, storeNameOf, type SearchStatus } from "./findStores";
import type { Key } from "./i18n";
import type { PickSpec } from "./pickSpec";
import type { StoresEdit } from "./storesEdit";
import { storeId } from "./storesNote";
import { planStops } from "./stopsPlan";
import type { Stop } from "./stops";

/** The field starts with the postcode of the place the user already gave, or is empty. */
export const pickStart = (placeText: string | undefined): string => postcodeOf(placeText) ?? "";

/**
 * The message for a search: why no market can be picked, or (for `found`) that some results were left out, so the user can tell "not found" from "found, but not usable".
 * `{n}` is the number left out. undefined when there is nothing to say.
 */
export function pickSays(spec: PickSpec, status: SearchStatus, skipped = 0): Key | undefined {
  const k = spec.keys;
  if (status === "none" && skipped > 0) return skipped === 1 ? k.noneSkippedOne : k.noneSkippedMany;
  if (status === "found") return skipped > 0 ? (skipped === 1 ? k.skippedOne : k.skippedMany) : undefined;
  const says: Partial<Record<SearchStatus, Key>> = {
    none: k.none,
    blocked: "nearFailBlocked",
    changed: "nearFailChanged",
    offline: "nearFailOffline",
    server: "nearFailServer",
    error: "nearFailError",
    cancelled: "nearStatusBusy",
    ambiguous: k.needZip,
    needsTown: k.needZip,
  };
  return says[status];
}

/** The stops of the Stores note's text (the rows of the stops table and the old store sections). */
export const stopsOf = (text: string): Stop[] => planStops(text).stops.map((s) => s.stop);

/** Is this market a stop of the note already? */
export const pickAdded = (spec: PickSpec, text: string, m: Market): boolean => isAdded(stopsOf(text), spec.chain, m);

/** The edit that adds the picked market as a stop (`Use` yes) with a name that is free in the note. */
export function pickAddEdit(spec: PickSpec, text: string, m: Market): StoresEdit {
  const taken = new Set(stopsOf(text).map((s) => storeId(s.name)));
  return addStoreEdit(spec.chain, m, storeNameOf(spec.chain, m, taken));
}
