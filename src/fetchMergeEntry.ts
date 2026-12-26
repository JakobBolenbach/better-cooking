// The line a run reports for one chain (issue #238, ADR 0012 "Errors"): the outcome with its notes, the counts of offers and regular rows written, a flyer's reason, the
// national flag of Lidl and the day of the rows kept. Split out of src/fetchMerge.ts (`mergeRun`). Pure, no Obsidian, no network, no clock. Tested through tests/fetchMerge.test.ts.

import { hasOfferRegion } from "./chains/lidlPayload";
import type { ChainOutcome, ChainStatus } from "./chains/types";
import type { ChainRun } from "./fetchMerge";
import type { RunEntry } from "./fetchStatus";

/** What `mergeRun` worked out for the line of a run. */
export interface EntryInput {
  status: ChainStatus;
  /** The offers that were written (undefined when the run was voided or gave none). */
  offers: ChainOutcome | undefined;
  /** The offers document was unchanged: the stored offers stay. */
  kept: boolean;
  /** How many offer rows the note really holds. */
  written: number;
  /** How many regular rows the run fetched. */
  fetched: number;
  notes: string[];
  /** The day of the rows kept from an earlier fetch. */
  keptDay: string | undefined;
  /** The run failed and the offers kept in the note are of a week that has ended. */
  expired?: true;
  /** The run failed and the note held no prices: there is nothing to keep. */
  nothingKept?: true;
}

/** Why a big document gave no rows, for the line: the chain's own reason, or a flyer that was read and not accepted (`tried`, and the run is `changed`). */
const flyerEntry = (run: ChainRun, status: ChainStatus): Pick<RunEntry, "flyer"> => {
  const why = run.offers?.docState ?? (run.offers?.tried && status === "changed" ? "unusable" : undefined);
  return why ? { flyer: why } : {};
};

/** Why a run that ended `offline` did not get through, from the part that failed (the offers part first). */
function whyOf(run: ChainRun, status: ChainStatus): Pick<RunEntry, "why"> {
  if (status !== "offline") return {};
  const part = [run.offers, run.regular].find((o) => o?.status === "offline");
  return { why: part?.failure ?? "offline" };
}

/** Why a partial run is partial, from the part that is (the offers part first). */
function gapOf(run: ChainRun, status: ChainStatus): Pick<RunEntry, "gap"> {
  const gap = status === "partial" ? [run.offers, run.regular].find((o) => o?.status === "partial")?.gap : undefined;
  return gap ? { gap } : {};
}

/** The summary line of one chain; `run` is the run as given, `r` the run as it was merged (voided when it failed). */
export function runEntry(run: ChainRun, r: ChainRun, i: EntryInput): RunEntry {
  const { status, offers, kept, notes } = i;
  return {
    name: r.chain.name,
    outcome: {
      status,
      products: [],
      urls: [],
      ...(notes.length ? { note: notes.join(" ") } : {}),
      ...(status === "error" && run.regular?.marketGone ? { marketGone: true as const } : {}),
    },
    offers: offers && !kept ? i.written : 0,
    ...(offers && !kept && offers.dropped ? { dropped: offers.dropped } : {}),
    ...flyerEntry(run, status),
    ...(run.chain.id === "lidl" && run.offers && !hasOfferRegion(run.market?.region) ? { national: true } : {}),
    regular: i.fetched,
    ...(i.keptDay ? { keptDay: i.keptDay } : {}),
    ...(i.expired ? { expired: true as const } : {}),
    ...(i.nothingKept ? { nothingKept: true as const } : {}),
    ...whyOf(run, status),
    ...gapOf(run, status),
  };
}
