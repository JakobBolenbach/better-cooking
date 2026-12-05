// The EDEKA block of "Where do you shop?" (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"), the logic without Preact: what the field starts with, what
// a search that did not find markets says, and the edit that adds the market the user picked. Pure. Tested in tests/edekaView.test.ts.

import { postcodeOf } from "./chainCandidates";
import { edeka } from "./chains/edeka";
import type { Market } from "./chains/types";
import { addStoreEdit, isAdded, storeNameOf, type SearchStatus } from "./findStores";
import type { Key } from "./i18n";
import type { StoresEdit } from "./storesEdit";
import { storeId } from "./storesNote";
import { planStops } from "./stopsPlan";
import type { Stop } from "./stops";

/** The field starts with the postcode of the place the user already gave, or is empty. */
export const edekaStart = (placeText: string | undefined): string => postcodeOf(placeText) ?? "";

const SAYS: Partial<Record<SearchStatus, Key>> = {
  none: "edekaNone",
  blocked: "nearFailBlocked",
  changed: "nearFailChanged",
  offline: "nearFailOffline",
  error: "nearFailError",
  cancelled: "nearStatusBusy",
  ambiguous: "edekaNone",
  needsTown: "edekaNone",
};

/** The message for a search that found no market to pick from; undefined for `found`. */
export const edekaSays = (status: SearchStatus): Key | undefined => SAYS[status];

/** The stops of the Stores note's text (the rows of the stops table and the old store sections). */
export const stopsOf = (text: string): Stop[] => planStops(text).stops.map((s) => s.stop);

/** Is this market a stop of the note already? */
export const edekaAdded = (text: string, m: Market): boolean => isAdded(stopsOf(text), edeka, m);

/** The edit that adds the picked market as a stop (`Use` yes) with a name that is free in the note. */
export function edekaAddEdit(text: string, m: Market): StoresEdit {
  const taken = new Set(stopsOf(text).map((s) => storeId(s.name)));
  return addStoreEdit(edeka, m, storeNameOf(edeka, m, taken));
}
