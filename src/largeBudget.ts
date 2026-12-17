// The budget of the one big download (Lidl's flyer PDF, ADR 0012 D13 "Budget, one rule", "The late body"), kept per file and day on this device:
// one download per file and day that delivers a body (also a body that comes late and is discarded); only a transfer that ends without any body (an
// error before the body, a lost connection, the cap of 600 s without an answer) may be repeated, once more that day, so at most two transfers, never
// two at once; a refusal and a body over the size cap are never repeated the same day. The file is named by its address (one per flyer). The record is a
// local value of this device (src/localStore.ts), not a note: nothing of it is synced. Pure apart from the `LocalStore` it is given. Tests:
// tests/largeBudget.test.ts.

import { FetchFailure, type BinaryResponse, type GetBinary } from "./chains/types";
import type { LocalStore } from "./localStore";
import type { BinaryHooks } from "./priceFetch";

/** How the transfers of a file ended today: without a body (a repeat is allowed once), with a body, refused, over the size cap. */
export type Ended = "none" | "body" | "refused" | "tooLarge";

export interface FileDay {
  day: string;
  /** Transfers that were started and ended today (a late end of the last one may still change `ended`). */
  transfers: number;
  ended: Ended;
}

/** The files of today by address. */
export type LargeTries = Record<string, FileDay>;

/** Why a file is not downloaded again today: a body arrived, a refusal, over the cap, or two transfers ended without a body. */
export type Spent = "body" | "refused" | "tooLarge" | "twice";

export type Verdict = { ok: true; second: boolean } | { ok: false; why: Spent };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ENDED = new Set<string>(["none", "body", "refused", "tooLarge"]);
const MAX_FILES = 20;

/** The records of today out of what the device stored (anything else, and other days, are not kept). */
export function readLargeTries(raw: unknown, today: string): LargeTries {
  const out: LargeTries = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [file, v] of Object.entries(raw).slice(0, MAX_FILES)) {
    const r = v as Partial<FileDay> | null;
    if (
      r &&
      r.day === today &&
      DAY.test(r.day) &&
      typeof r.transfers === "number" &&
      Number.isInteger(r.transfers) &&
      r.transfers >= 1 &&
      r.transfers <= 9 &&
      typeof r.ended === "string" &&
      ENDED.has(r.ended)
    )
      out[file] = { day: r.day, transfers: r.transfers, ended: r.ended };
  }
  return out;
}

/** May the file be downloaded now; `second` says that this is the repeat after a transfer without a body (the second of the day: up to 2 downloads). */
export function verdict(tries: LargeTries, file: string, today: string): Verdict {
  const t = tries[file];
  if (!t || t.day !== today) return { ok: true, second: false };
  if (t.ended === "body") return { ok: false, why: "body" };
  if (t.ended === "refused") return { ok: false, why: "refused" };
  if (t.ended === "tooLarge") return { ok: false, why: "tooLarge" };
  return t.transfers >= 2 ? { ok: false, why: "twice" } : { ok: true, second: true };
}

/** Did a transfer of today end without a body, so that the next tap may repeat it (and its question names the second download)? */
export const repeatable = (tries: LargeTries, today: string): boolean =>
  Object.keys(tries).some((f) => verdict(tries, f, today).ok && tries[f].transfers >= 1);

/**
 * Is a file spent for today (`verdict` says no: a body arrived, the host refused, a body was over the cap, or two transfers ended without a body)? Such
 * a file is not read again today whatever the note says; only a first transfer without any answer leaves the one repeat. One rule, kept in `verdict`.
 */
export const closedToday = (tries: LargeTries, today: string): boolean =>
  Object.keys(tries).some((f) => !verdict(tries, f, today).ok);

/** The record after one more transfer that ended like `ended`. */
export const afterTransfer = (tries: LargeTries, file: string, today: string, ended: Ended): LargeTries => ({
  ...tries,
  [file]: { day: today, transfers: (tries[file]?.day === today ? tries[file].transfers : 0) + 1, ended },
});

/** The record after the end of a transfer was told late (the run had stopped waiting): a body is a delivered body, anything else changes nothing. */
export const afterLate = (tries: LargeTries, file: string, today: string, end: "body" | "none"): LargeTries =>
  end === "body" && tries[file]?.day === today ? { ...tries, [file]: { ...tries[file], ended: "body" } } : tries;

/** How a failure ends a transfer for the record; undefined when no transfer happened (a start that was refused before any request). */
export function endedBy(e: unknown): Ended | undefined {
  if (!(e instanceof FetchFailure)) return "none";
  switch (e.kind) {
    case "blocked":
      return "refused";
    case "tooLarge":
      return "tooLarge";
    case "busy":
    case "another":
    case "limit":
    case "refused":
    case "spent":
      return undefined;
    default:
      return "none";
  }
}

/** The record of this device's day, read and written when it is used (nothing is held between two calls). */
export interface Ledger {
  read(): LargeTries;
  write(tries: LargeTries): void;
  today: string;
}

/**
 * The big download of a chain under the budget: refuses a file that is spent for today (`spent`, the reason in the message), records how each
 * transfer ended, and a late end (told by `hooks.onLate` after the run gave up waiting). `make` gives the guarded binary fetch with the hooks.
 */
export function budgeted(make: (hooks: BinaryHooks) => GetBinary, ledger: Ledger, onSlow?: () => void): GetBinary {
  return async (address): Promise<BinaryResponse> => {
    const v = verdict(ledger.read(), address, ledger.today);
    if (!v.ok) throw new FetchFailure("spent", v.why, address);
    const hooks: BinaryHooks = {
      ...(onSlow ? { onSlow } : {}),
      onLate: (end) => ledger.write(afterLate(ledger.read(), address, ledger.today, end)),
    };
    try {
      const res = await make(hooks)(address);
      // An answer with a body is a delivered one; an answer without one (the file is gone: 404) is not repeated today either.
      const ended: Ended = res.status >= 200 && res.status < 300 && res.bytes > 0 ? "body" : "refused";
      ledger.write(afterTransfer(ledger.read(), address, ledger.today, ended));
      return res;
    } catch (e) {
      const ended = endedBy(e);
      if (ended) ledger.write(afterTransfer(ledger.read(), address, ledger.today, ended));
      throw e;
    }
  };
}

/** The ledger over a device value (or none): read and written whenever it is used, nothing is held; a value that cannot be read or saved never stops a run. */
export function ledgerOver(store: LocalStore | undefined, today: string): Ledger {
  return {
    today,
    read: () => {
      try {
        return readLargeTries(store?.load(), today);
      } catch {
        return {};
      }
    },
    write: (tries) => {
      try {
        store?.save(tries);
      } catch {
        /* the next tap is then not limited by this device; the host's answer still is */
      }
    },
  };
}
