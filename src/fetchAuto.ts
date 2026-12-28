// The automatic fetch (issue #238, ADR 0012 "When", D14): which chains an automatic try may ask when the user opens the shopping plan. At most one
// try per chain and day (the last attempt in the chain's note counts, and the day of the last automatic try is kept per device as well, so an
// unreadable note does not cause a try on every opening), only while something is due, never within 7 days after a refusal or a changed page
// (after a changed page only until a newer parser of the chain),
// and not for a chain that still has a note per store of the beta (until the migration ran).
// Whether the device is online, the first-run confirmation and the switch are the service's (src/fetchPricesService.ts). Pure, no Obsidian, no
// clock (today is passed in). Tested in tests/fetchAuto.test.ts.

import type { WantedItem } from "./chains/types";
import { noteKind } from "./chainNotes";
import type { ChainTarget } from "./chainUse";
import { currentCatalog } from "./fetchMerge";
import type { Hold } from "./largeBudget";
import { pausedUntil, planStore, type PlanOptions } from "./fetchPlan";
import type { LocalStore } from "./localStore";
import { ownValue } from "./ownKeys";

/** The days of the last automatic try per chain id, as this device keeps them. */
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

/** Records that a chain was tried today; a value that cannot be saved is left (the note's last attempt still holds the chain for the day). */
export function markTriedIn(store: LocalStore | undefined, id: string, today: string): void {
  try {
    store?.save({ ...triesFrom(store, today), [id]: today });
  } catch {
    /* see above */
  }
}

/**
 * The chains with one big download that this device leaves out of the automatic fetch today (ADR 0012, #676): a phone or tablet, a confirmed
 * notice without the paragraph about it, or a flyer held after an unfinished transfer. The run and the bar ask the same.
 */
export const largeLeftOut =
  (device: { mobile: boolean; largeConfirmed: boolean; hold: Hold }, today: string) =>
  (t: ChainTarget): boolean =>
    t.chain?.large === true &&
    (device.mobile || !device.largeConfirmed || device.hold.active(today, t.market?.region ?? ""));

/** Why a chain is not asked by an automatic try; undefined when it may be. */
export type AutoSkip =
  "not-ours" | "unavailable" | "migrate" | "tried" | "attempted" | "paused" | "nothing-due" | "large-off";

/**
 * May an automatic try ask this chain today, and if not, why. `note` is the text of the chain's prices note ("" when there is none); `old` are the
 * chains that still have a note per store of the beta.
 */
export function autoSkip(
  target: ChainTarget,
  note: string,
  items: readonly WantedItem[],
  today: string,
  tries: AutoTries,
  options: PlanOptions = {},
  old: ReadonlySet<string> = new Set(),
  largeOff = false,
): AutoSkip | undefined {
  if (target.status !== "ready" || !target.chain) return "unavailable";
  // A chain with one big download (Lidl's flyer) is no part of the automatic fetch on a phone or tablet, nor on a device whose confirmed notice did not have its paragraph, nor while its flyer is held after an unfinished transfer (#676).
  if (largeOff && target.chain.large) return "large-off";
  const kind = noteKind(note);
  if (kind === "foreign") return "not-ours";
  if (kind === "old" || old.has(target.id)) return "migrate";
  if (ownValue(tries, target.id) === today) return "tried";
  const catalog = currentCatalog(note, target.chain, target.market);
  const header = catalog?.header;
  if (header?.attempt?.day === today) return "attempted";
  if (pausedUntil(header, today, target.chain)) return "paused";
  const plan = planStore(target.chain, catalog, items, today, {
    ...options,
    force: false,
  });
  return plan.offers || plan.wanted.length ? undefined : "nothing-due";
}

/** The chains in use that an automatic try may ask now. */
export function autoChains<T extends ChainTarget>(
  targets: readonly T[],
  texts: Record<string, string | undefined>,
  items: readonly WantedItem[],
  today: string,
  tries: AutoTries,
  choices: PlanOptions["choices"],
  old: ReadonlySet<string> = new Set(),
  extra: Pick<PlanOptions, "regularOnly"> & { largeOff?: (target: T) => boolean } = {},
): T[] {
  const { largeOff, ...plan } = extra;
  return targets.filter(
    (t) =>
      autoSkip(
        t,
        ownValue(texts, t.id) ?? "",
        items,
        today,
        tries,
        { choices, store: t.name, ...plan },
        old,
        largeOff?.(t) === true,
      ) === undefined,
  );
}
