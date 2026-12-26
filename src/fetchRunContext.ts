// What one "Fetch prices" run shares between its chains (src/fetchPricesService.ts): the time stamp of the note, the line for a chain that is not
// fetched, and the context of the run. Pure, no Obsidian. Tested through tests/fetchPricesService.test.ts.

import type { FetchResponse, Get, PdfReader } from "./chains/types";
import type { ProductChoice } from "./productChoices";
import type { PriceGet } from "./priceFetch";
import type { RunEntry } from "./fetchStatus";
import { todayIso } from "./parse";
import type { wantedOf } from "./fetchPlan";

const pad = (n: number): string => String(n).padStart(2, "0");

/** The fetch time as the note writes it: the day and the minute ("2026-12-02T14:05"). */
export const stampOf = (d: Date): string => `${todayIso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** A line for a chain that is not fetched. */
export const skipped = (name: string, why: NonNullable<RunEntry["skipped"]>): RunEntry => ({
  name,
  outcome: {
    status: why === "cancelled" ? "partial" : why === "nothingToAsk" ? "ok" : "error",
    products: [],
    urls: [],
  },
  offers: 0,
  regular: 0,
  skipped: why,
});

/**
 * The line for a chain whose step ended with an error that was not its attempt: nothing was asked, nothing was written. What its note holds is not
 * known here, so the line promises nothing about earlier prices (`nothingKept`, #697).
 */
export const errorLine = (name: string): RunEntry => ({
  name,
  outcome: { status: "error", products: [], urls: [] },
  offers: 0,
  regular: 0,
  nothingKept: true,
});

/** A promise that is resolved from outside. */
export function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

/** What the chains of one run share: the guarded fetch of each chain, the choices of the user, the settings of the tap, the chains held back by notes of the beta. */
export interface RunContext {
  wanted: ReturnType<typeof wantedOf>;
  /** The items no chain of the plan prices: what the reference target asks for (ADR 0012 D9), instead of `wanted`. */
  referenceWanted: ReturnType<typeof wantedOf>;
  choices: ProductChoice[];
  force: boolean;
  /** An automatic try: the smaller regular budget. */
  auto: boolean;
  gets: Map<string, PriceGet>;
  /** Resolved when the chains without a big file have ended: the one big download of the run waits for it (set by the service for a run). */
  afterOthers?: Promise<void>;
  /** The chains (ids) that still have a note per store of the beta in the prices folder: nothing is written for them until the migration ran. */
  migrate: ReadonlySet<string>;
  /** The market list of a chain, read at most once per run: the answers (or failures) by address, and the list's own guarded `get`. */
  lists: Map<string, Promise<FetchResponse>>;
  listGets: Map<string, Get>;
  /** Reads the text of a PDF (Lidl's flyer). */
  pdf: PdfReader;
}
