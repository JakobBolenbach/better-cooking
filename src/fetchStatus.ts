// What became of a fetch (issue #238, ADR 0012 "Errors"): which answers count as a refusal (blocked), when a page counts as changed, how a
// failure becomes the outcome of a chain, and the text that sums up a run for the user. Never retried with other headers, cookies or
// addresses; a refusal is shown as "not available" and the last prices are kept. Pure, no Obsidian, no network.
// Tests: tests/fetchStatus.test.ts.

import { formatDate, trIn, type Key, type Lang } from "./i18n";
import { FOLDER_NAMES } from "./priceFolder";
import { catalogBaseName } from "./priceCatalogNames";
import { causeOf } from "./fetchCause";
import {
  FetchFailure,
  PageChanged,
  type ChainOutcome,
  type ChainStatus,
  type DocState,
  type FailKind,
  type Gap,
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
 * "unexpected" for a status that is none of these (3xx that was not followed). Redirects are followed by Obsidian itself and are not visible here.
 */
export function classifyResponse(res: ResponseLike): FailKind | null {
  if (BLOCKED_STATUS.has(res.status)) return "blocked";
  if (res.headers["cf-mitigated"]) return "blocked";
  if (res.status >= 200 && res.status < 300) {
    return res.text.length <= CHALLENGE_MAX_BYTES && CHALLENGE.test(res.text) ? "blocked" : null;
  }
  if (READABLE_STATUS.has(res.status)) return null;
  if (res.status >= 400 && res.status < 500) return "blocked";
  return res.status >= 500 && res.status < 600 ? "server" : "unexpected";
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

const FAILED: Record<FailKind, { status: ChainStatus; note: string; docState?: ChainOutcome["docState"]; gap?: Gap }> =
  {
    blocked: { status: "blocked", note: "The site refused the request." },
    offline: { status: "offline", note: "No connection or no usable answer." },
    server: { status: "offline", note: "The server answered with an error." },
    timeout: { status: "offline", note: "The site did not answer in time." },
    unexpected: { status: "offline", note: "The site answered with something other than what was asked for." },
    tooLarge: { status: "changed", note: "An answer was larger than the size cap and was discarded." },
    limit: { status: "partial", note: "The limit of requests or bytes for this run was reached.", gap: "limit" },
    cancelled: { status: "partial", note: "Cancelled.", gap: "cancelled" },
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

/** Why a failure that ended a part `offline` did not get through, for the line of the run. */
const FAILURE: Partial<Record<FailKind, NonNullable<ChainOutcome["failure"]>>> = {
  offline: "offline",
  server: "server",
  timeout: "timeout",
  unexpected: "unexpected",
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
    const failure = f.status === "offline" ? FAILURE[error.kind] : undefined;
    const cause = f.status === "offline" ? causeOf(error) : undefined;
    return {
      status: f.status,
      products: [],
      urls,
      note: f.note,
      ...(docState ? { docState } : {}),
      ...(f.gap ? { gap: f.gap } : {}),
      ...(failure ? { failure } : {}),
      ...(cause ? { cause } : {}),
    };
  }
  if (error instanceof PageChanged) return { status: "changed", products: [], urls, note: error.message };
  // A code error is its own outcome, never "no connection". Only its class stays in the note (the text of an error may carry page content).
  const cause = causeOf(error);
  return {
    status: "error",
    products: [],
    urls,
    note: `Unexpected error while reading the page${cause ? ` (${cause})` : ""}.`,
    ...(cause ? { cause } : {}),
  };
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
  /** A partial run: why, for the line. */
  gap?: Gap;
  /** The chain failed and the note held no prices: nothing to keep, so the line says nothing about earlier prices. */
  nothingKept?: true;
  /** Nothing was due for the chain: it asked nothing and read nothing (set where the run decides that, not guessed from the counts). */
  nothingDue?: true;
  /** `offline`: no answer at all, a server error (5xx), no answer in time, or an answer that was not what was asked for; the line says which and what to do. */
  why?: "offline" | "server" | "timeout" | "unexpected";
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

/** The words for why a run is partial; "not everything was read" where no code says more. */
const gapKey = (gap: Gap | undefined): Key =>
  (
    ({
      limit: "fetchGapLimit",
      cancelled: "fetchGapCancelled",
      connection: "fetchGapConnection",
      unreadable: "fetchGapUnreadable",
      missing: "fetchGapMissing",
      oldFlyer: "fetchGapOldFlyer",
    }) as const
  )[gap!] ?? "fetchGapOther";

/** What the box says in lines of its own, by chain name: paused chains, and chains whose offers ended. */
export interface SaidInBox {
  paused?: ReadonlySet<string>;
  ended?: ReadonlySet<string>;
}

/** The user's line for one chain ("Aldi Nord: 306 offers, 14 regular prices", "Penny refused the request ..."). */
export function entryText(e: RunEntry, lang: Lang, said: SaidInBox = {}): string {
  const line = entryLine(e, lang, said);
  return e.national && !e.skipped ? `${line} (${trIn(lang, "fetchNational")})` : line;
}

function entryLine(e: RunEntry, lang: Lang, said: SaidInBox): string {
  const name = e.name;
  if (e.nothingDue) return due(e, lang);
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
  // What happens to the earlier prices: kept while they are valid, else the plan goes on with the usual ones (estimates); nothing when there were none.
  const tail = e.nothingKept ? "" : pricesOf([e], lang, said);
  switch (e.outcome.status) {
    case "ok":
      return trIn(lang, "fetchOk", { name, parts: parts(e, lang) });
    case "partial":
      return trIn(lang, "fetchPartial", { name, parts: parts(e, lang), why: trIn(lang, gapKey(e.gap)) });
    case "blocked":
      return e.keptDay && !e.expired
        ? trIn(lang, "fetchBlockedKept", { name, day: formatDate(e.keptDay, lang) })
        : tidy(trIn(lang, "fetchBlocked", { name, tail }));
    case "changed":
      return tidy(trIn(lang, "fetchChanged", { name, tail }));
    case "offline": {
      const key = {
        offline: "fetchOffline",
        server: "fetchServer",
        timeout: "fetchTimeout",
        unexpected: "fetchUnexpected",
      } as const;
      return trIn(lang, key[e.why ?? "offline"], { name });
    }
    case "error":
      return e.outcome.marketGone
        ? tidy(trIn(lang, "fetchMarketSearch", { name, tail }))
        : trIn(lang, "fetchError", { name });
  }
}

/** A line whose `{tail}` was empty: no double or trailing space. */
const tidy = (line: string): string => line.replace(/ {2,}/g, " ").trim();

/** The chain was asked and could not be reached (no answer, a server error, no answer in time); a site that answered with the wrong thing was reached. */
const unreached = (e: RunEntry): boolean =>
  !e.skipped && !e.flyer && e.outcome.status === "offline" && e.why !== "unexpected";

/** A failure that is told by its short reason; what to do and what happens to the earlier prices are said once for all of them, at the end. */
const shortFailure = (e: RunEntry): boolean =>
  !e.skipped && !e.flyer && (e.outcome.status === "offline" || (e.outcome.status === "error" && !e.outcome.marketGone));

/** What to do after the failures: check the connection when one of them was no answer or no answer in time, else try later; nothing for a code error or an unexpected answer alone. */
function actionOf(failed: readonly RunEntry[], lang: Lang): string {
  const button = trIn(lang, "fetchButton");
  const why = failed.flatMap((e) => (e.outcome.status === "offline" ? [e.why ?? "offline"] : []));
  if (why.some((w) => w === "offline" || w === "timeout")) return trIn(lang, "fetchActionCheck", { button });
  return why.includes("server") ? trIn(lang, "fetchActionLater", { button }) : "";
}

/**
 * What happens to the earlier prices of the failed chains: nothing when they had none or their paused line says it; else "kept", "the offers ended,
 * the plan works with the usual prices", or both with the chains of each named. A chain the box calls ended already is not called so again (#704).
 */
function pricesOf(failed: readonly RunEntry[], lang: Lang, said: SaidInBox): string {
  const known = failed.filter((e) => !e.nothingKept && !said.paused?.has(e.name));
  if (!known.length) return "";
  const kept = known.filter((e) => !e.expired);
  if (kept.length === known.length) return trIn(lang, "fetchTailKept");
  const expired = known.filter((e) => e.expired);
  const ended = expired.filter((e) => said.ended?.has(e.name));
  const unsaid = expired.filter((e) => !ended.includes(e));
  const names = (list: readonly RunEntry[]): string => list.map((e) => e.name).join(", ");
  const sentence = trIn(lang, "fetchTailExpired");
  return [
    !unsaid.length ? "" : unsaid.length === known.length ? sentence : `${names(unsaid)}: ${sentence}`,
    ended.length ? trIn(lang, "fetchTailUsualFor", { names: names(ended) }) : "",
    kept.length ? trIn(lang, "fetchTailKeptFor", { names: names(kept) }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The chain was asked (or had nothing due) and all is well: nothing to do for the user. */
const fine = (e: RunEntry): boolean => !e.flyer && e.outcome.status === "ok";

/** The chains that are fine, at the end: several plain ones by name in one line, a chain with a detail (rows left out, national flyer) in its own. */
function fineLines(entries: readonly RunEntry[], lang: Lang): string[] {
  const names = (list: readonly RunEntry[]): string => list.map((e) => e.name).join(", ");
  const idle = entries.filter((e) => e.nothingDue);
  const plain = entries.filter((e) => fine(e) && !e.nothingDue && !e.skipped && !e.dropped && !e.national);
  const rest = entries.filter((e) => fine(e) && !e.nothingDue && !plain.includes(e));
  return [
    ...rest.map((e) => entryText(e, lang)),
    ...(plain.length > 1
      ? [trIn(lang, "fetchDoneFor", { names: names(plain) })]
      : plain.map((e) => entryText(e, lang))),
    ...(idle.length ? [trIn(lang, "fetchNothingDue", { name: names(idle) })] : []),
  ];
}

/**
 * The summary of a run, one line per thing to know, joined with line breaks: what did not work first (#704), then once what to do and what happens to the
 * earlier prices, then the chains that are fine. When none of the chains that were asked answered (at least two; a chain with nothing due is not counted)
 * that is one sentence. `said` is what the box says in lines of its own: the refusal or changed page of a paused chain is left out here, and so is
 * what its line says about the prices.
 */
export function summarizeRun(entries: RunEntry[], lang: Lang, said: SaidInBox = {}): string {
  const asked = entries.filter((e) => !e.nothingDue && !e.skipped);
  const all = asked.length >= 2 && asked.every(unreached);
  const failed = entries.filter((e) => shortFailure(e) && (!all || unreached(e)));
  const told = (e: RunEntry): boolean =>
    !!said.paused?.has(e.name) &&
    !e.skipped &&
    !e.flyer &&
    (e.outcome.status === "blocked" || e.outcome.status === "changed");
  const problems = entries.filter((e) => !fine(e) && !failed.includes(e) && !told(e));
  return [
    ...problems.map((e) => entryText(e, lang, said)),
    ...(all ? [trIn(lang, "fetchAllOffline")] : failed.map((e) => entryText(e, lang))),
    actionOf(failed, lang),
    pricesOf(failed, lang, said),
    ...fineLines(entries, lang),
  ]
    .filter(Boolean)
    .join("\n");
}

const due = (e: RunEntry, lang: Lang): string => trIn(lang, "fetchNothingDue", { name: e.name });
