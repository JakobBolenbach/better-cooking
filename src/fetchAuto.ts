// The automatic fetch (issue #238, ADR 0012 "When"): which stores an automatic try may ask when the user opens the shopping plan. At most one
// try per store and day (the last attempt in the store's note counts, and the day of the last automatic try is kept per device as well, so an
// unreadable note does not cause a try on every opening), only while something is due, never within 7 days after a refusal or a changed page.
// Whether the device is online, the first-run confirmation and the switch are the service's (src/fetchPricesService.ts). Pure, no Obsidian, no
// clock (today is passed in). Tested in tests/fetchAuto.test.ts.

import type { WantedItem } from "./chains/types";
import { currentCatalog } from "./fetchMerge";
import { pausedUntil, planStore, targetOf, type PlanOptions } from "./fetchPlan";
import { isCatalogText, parseCatalog } from "./priceCatalog";
import type { LocalStore } from "./localStore";
import type { StoreInfo } from "./storesNote";

/** The days of the last automatic try per store id, as this device keeps them. */
export type AutoTries = Record<string, string>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The switch as stored: only a stored `true` is on (a device that confirmed before the box existed never chose it). */
export const readAutoSwitch = (raw: unknown): boolean => raw === true;

/** The tries of today out of what the device stored (anything else, and older days, are not kept). */
export function readTries(raw: unknown, today: string): AutoTries {
  const out: AutoTries = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, day] of Object.entries(raw))
    if (typeof day === "string" && DAY.test(day) && day === today) out[id] = day;
  return out;
}

/** The tries of today on this device; a value that cannot be read is no tries. */
export function triesFrom(store: LocalStore | undefined, today: string): AutoTries {
  try {
    return readTries(store?.load(), today);
  } catch {
    return {};
  }
}

/** Records that a store was tried today; a value that cannot be saved is left (the note's last attempt still holds the store for the day). */
export function markTriedIn(store: LocalStore | undefined, id: string, today: string): void {
  try {
    store?.save({ ...triesFrom(store, today), [id]: today });
  } catch {
    /* see above */
  }
}

/** Why a store is not asked by an automatic try; undefined when it may be. */
export type AutoSkip = "not-ours" | "unavailable" | "tried" | "attempted" | "paused" | "nothing-due";

/** May an automatic try ask this store today, and if not, why. `note` is the text of the store's prices note ("" when there is none). */
export function autoSkip(
  store: StoreInfo,
  note: string,
  items: readonly WantedItem[],
  today: string,
  tries: AutoTries,
  options: PlanOptions = {},
): AutoSkip | undefined {
  const target = targetOf(store);
  if (target?.kind !== "ready") return "unavailable";
  if (note.trim() && !parseCatalog(note).ok && !isCatalogText(note)) return "not-ours";
  if (tries[store.id] === today) return "tried";
  const catalog = currentCatalog(note, target.chain, target.market);
  const header = catalog?.header;
  if (header?.attempt?.day === today) return "attempted";
  if (pausedUntil(header, today)) return "paused";
  const plan = planStore(target.chain, catalog, items, today, {
    ...options,
    force: false,
  });
  return plan.offers || plan.wanted.length ? undefined : "nothing-due";
}

/** The stores of a Stores note with a chain that an automatic try may ask now. */
export function autoStores(
  stores: readonly StoreInfo[],
  texts: Record<string, string | undefined>,
  items: readonly WantedItem[],
  today: string,
  tries: AutoTries,
  choices: PlanOptions["choices"],
): StoreInfo[] {
  return stores.filter(
    (s) => autoSkip(s, texts[s.id] ?? "", items, today, tries, { choices, store: s.name }) === undefined,
  );
}
