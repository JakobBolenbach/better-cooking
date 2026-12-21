// What became of a fetch (issue #238, ADR 0012 "Errors"): which answers count as a refusal (blocked), when a page counts as changed, how a
// failure becomes the outcome of a chain, and the text that sums up a run for the user. Never retried with other headers, cookies or
// addresses; a refusal is shown as "not available" and the last prices are kept. Pure, no Obsidian, no network.
// Tests: tests/fetchStatus.test.ts.

import { formatDate, trIn, type Key, type Lang } from "./i18n";
import { FOLDER_NAMES } from "./priceFolder";
import { catalogBaseName } from "./priceCatalogNames";
import {
  FetchFailure,
  PageChanged,
  type ChainOutcome,
  type ChainStatus,
  type DocState,
  type FailKind,
} from "./chains/types";

/** Statuses of a refusal (rate limit, forbidden, unauthorized, service unavailable). */
const BLOCKED_STATUS = new Set([401, 403, 429, 503]);
/** Answers a parser may read: any 2xx, and "not there" (next week's offers that are not published yet). */
const READABLE_STATUS = new Set([404, 410]);
/** A challenge page is small; larger bodies are real pages that may mention these words. */
const CHALLENGE_MAX_BYTES = 150_000;
const CHALLENGE =
  /access denied|client challenge|enable javascript and cookies|please enable javascript|verify you are (?:a )?human|are you a robot|captcha|attention required|just a moment\.\.\.|pardon our interruption/i;

/** The share of implausible prices above which a page counts as changed (ADR: more than 10 %). */
export const IMPLAUSIBLE_SHARE = 0.1;
/** A fetch with fewer rows than this share of the last count counts as changed (ADR: 30 %). */
export const BASELINE_SHARE = 0.3;
/** Without a baseline (first fetch, forgotten, new parser) at least this many valid rows are accepted. */
export const MIN_ROWS = 5;
/** A baseline older than this many days without a successful write is forgotten. */
export const BASELINE_DAYS = 28;

export interface ResponseLike {
  status: number;
  headers: Record<string, string>;
  text: string;
}

/**
 * Whether an answer may be read, or why not: null for a readable answer; "blocked" for a refusal (401, 403, 429, 503, other 4xx except
 * 404 and 410, a `cf-mitigated` header, a small page that is a challenge or "access denied"); "server" for a server error (5xx other than a refusal);
 * "offline" for an unexpected status (3xx that was not followed). Redirects are followed by Obsidian itself and are not visible here.
 */
export function classifyResponse(res: ResponseLike): FailKind | null {
  if (BLOCKED_STATUS.has(res.status)) return "blocked";
  if (res.headers["cf-mitigated"]) return "blocked";
  if (res.status >= 200 && res.status < 300) {
    return res.text.length <= CHALLENGE_MAX_BYTES && CHALLENGE.test(res.text) ? "blocked" : null;
  }
  if (READABLE_STATUS.has(res.status)) return null;
  if (res.status >= 400 && res.status < 500) return "blocked";
  return res.status >= 500 && res.status < 600 ? "server" : "offline";
}

/** A note for a page whose share of implausible prices is above the limit, else undefined. */
export function implausibleShare(bad: number, total: number): string | undefined {
  if (total <= 0 || bad / total <= IMPLAUSIBLE_SHARE) return undefined;
  return `${bad} of ${total} prices are not plausible, so the page is taken as changed.`;
}

/** The last count that serves as baseline, or undefined when it is forgotten (older than 28 days, or written by another parser version). */
export function usableBaseline(
  last: { count: number; day: string; parser?: string } | undefined,
  today: string,
  parser: string,
): number | undefined {
  if (!last || last.count <= 0 || (last.parser && last.parser !== parser)) return undefined;
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last.day}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(days) && days <= BASELINE_DAYS ? last.count : undefined;
}

/** `changed` if the fetch has fewer rows than 30 % of the baseline (or fewer than MIN_ROWS without one), else null. */
export function countCheck(count: number, baseline: number | undefined): ChainOutcome["status"] | null {
  if (baseline === undefined) return count >= MIN_ROWS ? null : "changed";
  return count >= baseline * BASELINE_SHARE ? null : "changed";
}

const FAILED: Record<FailKind, { status: ChainStatus; note: string; docState?: ChainOutcome["docState"] }> = {
  blocked: { status: "blocked", note: "The site refused the request." },
  offline: { status: "offline", note: "No connection or no usable answer." },
  server: { status: "offline", note: "The server answered with an error." },
  timeout: { status: "offline", note: "The site did not answer in time." },
  tooLarge: { status: "changed", note: "An answer was larger than the size cap and was discarded." },
  limit: { status: "partial", note: "The limit of requests or bytes for this run was reached." },
  cancelled: { status: "partial", note: "Cancelled." },
  busy: { status: "partial", note: "An earlier download is still running in the background.", docState: "busy" },
  // Guard of the one-file-per-run rule (src/priceFetch.ts): a run has one chain and one flyer, so it is not reached today.
  another: {
    status: "partial",
    note: "Another file was read in this run; this one follows with the next tap.",
    docState: "second",
  },
  spent: { status: "partial", note: "This file is not downloaded again today." },
  refused: { status: "error", note: "An address was not allowed." },
};

/** The state of a file that is spent for today, by the reason `largeBudget` gave. */
const SPENT: Record<string, NonNullable<ChainOutcome["docState"]>> = {
  body: "spentBody",
  refused: "spentRefused",
  tooLarge: "spentTooLarge",
  twice: "spentTwice",
  held: "spentHeld",
};

/** Did the part give rows to use: `ok` or `partial`? A refusal, a changed page, no connection and an error did not. */
export const gaveRows = (o: ChainOutcome | undefined): o is ChainOutcome =>
  o?.status === "ok" || o?.status === "partial";

/** The outcome for an error thrown by `get` (or by a parser): only `partial` (limit, cancel) keeps rows, the chain adds the ones it has so far (types.ts, ChainOutcome). */
export function failedOutcome(error: unknown, urls: string[]): ChainOutcome {
  if (error instanceof FetchFailure) {
    const f = FAILED[error.kind];
    const docState = error.kind === "spent" ? SPENT[error.message] : f.docState;
    const failure = f.status === "offline" ? (error.kind as "offline" | "server" | "timeout") : undefined;
    return {
      status: f.status,
      products: [],
      urls,
      note: f.note,
      ...(docState ? { docState } : {}),
      ...(failure ? { failure } : {}),
    };
  }
  if (error instanceof PageChanged) return { status: "changed", products: [], urls, note: error.message };
  // A code error is its own outcome, never "no connection". Only its class stays in the note (the text of an error may carry page content).
  const what = error instanceof Error && /^\w{1,40}$/.test(error.name) ? ` (${error.name})` : "";
  return { status: "error", products: [], urls, note: `Unexpected error while reading the page${what}.` };
}

/** One chain's result in a run, for the summary. */
export interface RunEntry {
  name: string;
  outcome: ChainOutcome;
  /** Offers written or fetched, and regular prices. */
  offers: number;
  regular: number;
  /** The day of the prices that stay (ISO), for a refusal: "Prices of 30.11. are kept." */
  keptDay?: string;
  /** The chain failed and the offers kept are of a week that has ended: the line says the plan works with the usual prices, not that the earlier prices are kept. */
  expired?: true;
  /** `offline` only: no answer at all, a server error (5xx) or no answer in time; the line says which and what to do. */
  why?: "offline" | "server" | "timeout";
  /** Rows of the source that were read but not kept (Lidl's flyer); the line says how many. */
  dropped?: number;
  /** A big document (Lidl's flyer) gave no rows, and why; the line says what happened and what to do (`fetchLarge*`), instead of "page changed" or "not everything was read". */
  flyer?: DocState | "unusable";
  /** The offers are the national ones because the representative market has no offer region (a hand-typed id, no region known): the line says so (ADR 0012 D5). */
  national?: boolean;
  /** The chain was not fetched: it is not built (`unavailable`), no stop of it has a market id (`noMarket`), its markets are not in the chain's list any more, the note in the way is not ours, a note per store of the beta waits for the migration (`migrate`), the run was cancelled before it, or (reference target) no item was left to ask after the chains of the run (`nothingToAsk`). */
  skipped?: "unavailable" | "noMarket" | "marketGone" | "foreign" | "migrate" | "cancelled" | "nothingToAsk";
}

const count = (lang: Lang, n: number, one: Key, many: Key): string => trIn(lang, n === 1 ? one : many, { n });

/** "306 offers, 14 regular prices"; only the parts that are not 0 ("nothing new" when both are). */
function parts(e: RunEntry, lang: Lang): string {
  const out: string[] = [];
  if (e.offers) out.push(count(lang, e.offers, "fetchOffer1", "fetchOfferN"));
  if (e.regular) out.push(count(lang, e.regular, "fetchRegular1", "fetchRegularN"));
  if (e.dropped) out.push(trIn(lang, "fetchDropped", { n: e.dropped }));
  return out.length ? out.join(", ") : trIn(lang, "fetchNothingNew");
}

/** The user's line for one chain ("Aldi Nord: 306 offers, 14 regular prices", "Penny refused the request ..."). */
export function entryText(e: RunEntry, lang: Lang): string {
  const line = entryLine(e, lang);
  return e.national && !e.skipped ? `${line} (${trIn(lang, "fetchNational")})` : line;
}

function entryLine(e: RunEntry, lang: Lang): string {
  const name = e.name;
  if (e.skipped) {
    const key = {
      unavailable: "fetchUnavailable",
      noMarket: "fetchNoMarket",
      marketGone: "fetchMarketGone",
      foreign: "fetchForeign",
      migrate: "fetchMigrate",
      cancelled: "fetchCancelled",
      nothingToAsk: "fetchNothingToAsk",
    } as const;
    return trIn(lang, key[e.skipped], { name, note: `${FOLDER_NAMES[lang]}/${catalogBaseName(name)}.md` });
  }
  if (e.flyer) {
    const key = {
      readBefore: "fetchLargeReadBefore",
      second: "fetchLargeSecond",
      busy: "fetchLargeBusy",
      noFlyer: "fetchLargeNoFlyer",
      spentBody: "fetchLargeSpentBody",
      spentRefused: "fetchLargeSpentRefused",
      spentTooLarge: "fetchLargeSpentTooLarge",
      spentTwice: "fetchLargeSpentTwice",
      spentHeld: "fetchLargeSpentHeld",
      unusable: "fetchLargeUnusable",
    } as const;
    return trIn(lang, key[e.flyer], { name });
  }
  // What happens to the earlier prices: kept while they are valid, else the plan goes on with the usual ones (estimates).
  const tail = trIn(lang, e.expired ? "fetchTailExpired" : "fetchTailKept");
  const button = trIn(lang, "fetchButton");
  switch (e.outcome.status) {
    case "ok":
      return trIn(lang, "fetchOk", { name, parts: parts(e, lang) });
    case "partial":
      return trIn(lang, "fetchPartial", { name, parts: parts(e, lang) });
    case "blocked":
      return e.keptDay && !e.expired
        ? trIn(lang, "fetchBlockedKept", { name, day: formatDate(e.keptDay, lang) })
        : trIn(lang, "fetchBlocked", { name, tail });
    case "changed":
      return trIn(lang, "fetchChanged", { name });
    case "offline": {
      const key = { offline: "fetchOffline", server: "fetchServer", timeout: "fetchTimeout" } as const;
      return trIn(lang, key[e.why ?? "offline"], { name, tail, button });
    }
    case "error":
      return trIn(lang, e.outcome.marketGone ? "fetchMarketSearch" : "fetchError", { name, tail });
  }
}

/** Nothing was due for the chain (the run asked nothing and read nothing). */
const nothingDue = (e: RunEntry): boolean =>
  !e.skipped && !e.flyer && e.outcome.status === "ok" && e.offers === 0 && e.regular === 0 && !e.dropped;

/** The chain was asked and could not be reached (no answer, a server error, no answer in time). */
const unreached = (e: RunEntry): boolean => !e.skipped && !e.flyer && e.outcome.status === "offline";

/**
 * The summary of a run: one line per chain, joined with " · ". When every chain that was asked failed to be reached (at least two; a chain with
 * nothing due is not counted against it) the failures are one line: no chain could be reached, check the connection and tap again.
 */
export function summarizeRun(entries: RunEntry[], lang: Lang): string {
  const asked = entries.filter((e) => !nothingDue(e) && !e.skipped);
  const all = asked.length >= 2 && asked.every(unreached);
  const lines = all
    ? [
        trIn(lang, "fetchAllOffline", { button: trIn(lang, "fetchButton") }),
        ...entries.filter((e) => !unreached(e)).map((e) => entryText(e, lang)),
      ]
    : entries.map((e) => entryText(e, lang));
  return lines.join(" · ");
}
