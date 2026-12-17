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
export type Spent = "body" | "refused" | "tooLarge" | "twice" | "held";

export type Verdict = { ok: true } | { ok: false; why: Spent };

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

/** May the file be downloaded now: the first transfer of the day, or the one repeat after a transfer without a body (up to 2 downloads a day). */
export function verdict(tries: LargeTries, file: string, today: string): Verdict {
  const t = tries[file];
  if (!t || t.day !== today) return { ok: true };
  if (t.ended === "body") return { ok: false, why: "body" };
  if (t.ended === "refused") return { ok: false, why: "refused" };
  if (t.ended === "tooLarge") return { ok: false, why: "tooLarge" };
  return t.transfers >= 2 ? { ok: false, why: "twice" } : { ok: true };
}

/** The record after one more transfer that ended like `ended`. */
export const afterTransfer = (tries: LargeTries, file: string, today: string, ended: Ended): LargeTries => ({
  ...tries,
  [file]: { day: today, transfers: (tries[file]?.day === today ? tries[file].transfers : 0) + 1, ended },
});

/** The record once the answer of a transfer that `afterTransfer(…, "none")` marked as started is known: same count, the way it ended. */
export const settled = (tries: LargeTries, file: string, today: string, ended: Ended): LargeTries =>
  tries[file]?.day === today ? { ...tries, [file]: { ...tries[file], ended } } : tries;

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

/** The failures that end a transfer with an answer (or a refusal) of the host: not a cancel, a timeout or a crash, which leave the file unfinished. */
const ANSWERED = new Set(["offline", "server", "blocked", "tooLarge"]);

/** What the automatic fetch is held back from: files whose last transfer was left unfinished (see `holdOver`). */
export interface Hold {
  has(file: string): boolean;
  add(file: string): void;
  clear(file: string): void;
}

/**
 * The big download of a chain under the budget: refuses a file that is spent for today (`spent`, the reason in the message), writes the record
 * "a transfer without a body started" BEFORE the request (a crash or a quit during the download then counts as a transfer without a body), settles it
 * by how the transfer ended, and tells a late end (`hooks.onLate`, after the run gave up waiting). A file whose transfer was left unfinished (a cancel, a
 * timeout, a quit; a late body is discarded) is held: an automatic fetch (`auto`) does not download it again, a tap does under the budget. `make` gives
 * the guarded binary fetch with the hooks.
 */
export function budgeted(
  make: (hooks: BinaryHooks) => GetBinary,
  ledger: Ledger,
  onSlow?: () => void,
  hold?: Hold,
  auto = false,
): GetBinary {
  return async (address): Promise<BinaryResponse> => {
    const v = verdict(ledger.read(), address, ledger.today);
    if (!v.ok) throw new FetchFailure("spent", v.why, address);
    if (auto && hold?.has(address)) throw new FetchFailure("spent", "held", address);
    const before = ledger.read();
    ledger.write(afterTransfer(before, address, ledger.today, "none"));
    const wasHeld = hold?.has(address) === true;
    hold?.add(address);
    const hooks: BinaryHooks = {
      ...(onSlow ? { onSlow } : {}),
      onLate: (end) => {
        ledger.write(afterLate(ledger.read(), address, ledger.today, end));
        if (end === "none") hold?.clear(address);
      },
    };
    try {
      const res = await make(hooks)(address);
      // An answer with a body is a delivered one; an answer without one (the file is gone: 404) is not repeated today either.
      const body = res.status >= 200 && res.status < 300 && res.bytes > 0;
      ledger.write(settled(ledger.read(), address, ledger.today, body ? "body" : "refused"));
      if (body) hold?.clear(address);
      return res;
    } catch (e) {
      const ended = endedBy(e);
      // No transfer happened (a start that was refused before any request): the record is as it was.
      if (!ended) ledger.write(before);
      else ledger.write(settled(ledger.read(), address, ledger.today, ended));
      if (!ended ? !wasHeld : e instanceof FetchFailure && ANSWERED.has(e.kind)) hold?.clear(address);
      throw e;
    }
  };
}

/**
 * The files an automatic fetch must not download again, by address, kept on this device (`LocalStore`, not a note): those whose last transfer was left
 * unfinished. A new flyer has a new address, so the hold ends with the week. Read and written when used; at most 20 files.
 */
export function holdOver(store: LocalStore | undefined): Hold {
  const read = (): string[] => {
    try {
      const raw: unknown = store?.load();
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(-MAX_FILES) : [];
    } catch {
      return [];
    }
  };
  const write = (files: string[]): void => {
    try {
      store?.save(files.slice(-MAX_FILES));
    } catch {
      /* the automatic fetch is then not held back by this device; the day's budget still is */
    }
  };
  return {
    has: (file) => read().includes(file),
    add: (file) => {
      const now = read();
      if (!now.includes(file)) write([...now, file]);
    },
    clear: (file) => {
      const now = read();
      if (now.includes(file)) write(now.filter((f) => f !== file));
    },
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
