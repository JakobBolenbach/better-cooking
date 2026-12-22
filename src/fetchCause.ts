// The short cause of a failed attempt that the fetched-price note keeps in its `error:` field (#688), so that a failure of a past run can still be read: one of
// `timeout`, `server`, `offline`, `unexpected`, a `net::ERR_…` code of the transport, or the class name of a code error. Never the text of an error, a page or an
// address. Pure, no Obsidian, no network. Tests: tests/fetchCause.test.ts.

import { FetchFailure } from "./chains/types";

const NET_CODE = /net::ERR_[A-Z0-9_]{2,40}/;
const WORD = /^(?:timeout|server|offline|unexpected)$/;
const CLASS_NAME = /^[A-Z][A-Za-z0-9]{0,39}$/;

/** The `net::ERR_…` code in an error's message, if it has one. */
export const netCodeOf = (e: unknown): string | undefined =>
  e instanceof Error ? NET_CODE.exec(e.message)?.[0] : undefined;

/** Is the text a cause the note may hold? (The reader and the writer of the header use the same rule.) */
export const readCause = (s: string): string | undefined =>
  WORD.test(s) || (/^net::ERR_[A-Z0-9_]{2,40}$/.test(s) && s.length <= 60) || CLASS_NAME.test(s) ? s : undefined;

/** The cause of a failure that ended a part as `offline` or `error`; undefined for a failure that is no reason of its own (a refusal, a changed page, a cancel). */
export function causeOf(error: unknown): string | undefined {
  if (error instanceof FetchFailure) {
    switch (error.kind) {
      case "timeout":
      case "server":
      case "unexpected":
        return error.kind;
      case "offline":
        return error.detail && readCause(error.detail) ? error.detail : "offline";
      default:
        return undefined;
    }
  }
  if (error instanceof Error) return CLASS_NAME.test(error.name) ? error.name : "Error";
  return "Error";
}
