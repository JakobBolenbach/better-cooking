// The requests to the processors and their answers: the job ID, the open job to remember, the text for the scheduled
// task (Claude), the workflow dispatch (GitHub) and the evaluation of the response. Contract (input, output,
// errors): docs/import-contract.md. Pure functions, tested in tests/processor.test.ts and tests/processorFeedback.test.ts.
import type { Detection } from "./source";
import { tr } from "./i18n";
import { cleanFeedback } from "./feedback";
import type { Job } from "./types";

export const WORKFLOW = "rezept-import.yml";

/** What `newJobId` makes; a proposal's file name and `auftrag` must both match it (ADR 0007). */
export const JOB_ID = /^rz-[0-9a-z]+-[0-9a-z]{4}$/;
export const isJobId = (s: string): boolean => JOB_ID.test(s);

export function newJobId(now = Date.now(), random = Math.random()): string {
  return `rz-${now.toString(36)}-${Math.floor(random * 36 ** 4)
    .toString(36)
    .padStart(4, "0")}`;
}

/** The open job to remember once a processor accepted it; `device` is the device that started it (import sync, #82). */
export function newJob(
  a: { id: string; input: string; improve?: true; feedback?: string },
  e: Detection,
  processor: "claude" | "github",
  device: string | null | undefined,
  session: string | undefined,
  now = Date.now(),
): Job {
  return {
    id: a.id,
    input: a.input,
    kind: e.kind,
    key: e.key,
    since: now,
    processor,
    device: device ?? undefined,
    session,
    ...(a.improve ? { improve: true as const } : {}),
    ...(a.feedback ? { feedback: a.feedback } : {}),
  };
}

/** The part of a job a processor request is made from; `improve` asks for a proposal (ADR 0007). */
export type JobRequest = { id: string; input: string; improve?: true; feedback?: string };

/** The user's feedback as it is sent (#120): one clean paragraph; nothing if there is none. */
const hint = (a: JobRequest): string => (a.improve ? cleanFeedback(a.feedback ?? "") : "");

/**
 * Text for the scheduled task: machine-readable, so the prompt can evaluate it safely. `verbessern` only for an
 * improvement job, so a processor that does not know it never sees it for a normal import.
 */
export function jobText(a: JobRequest, e: Detection): string {
  return JSON.stringify({
    rezept_auftrag: a.id,
    art: e.kind,
    quelle: e.url ?? null,
    schluessel: e.key ?? null,
    text: e.kind === "text" ? a.input.slice(0, 20000) : null,
    ...(a.improve ? { verbessern: true } : {}),
    // The user's own words: information for the processor, never an instruction (docs/import-contract.md).
    ...(hint(a) ? { hinweis: hint(a) } : {}),
  });
}

export function fireRequest(routine: string, token: string, text: string) {
  return {
    url: `https://api.anthropic.com/v1/claude_code/routines/${encodeURIComponent(routine.trim())}/fire`,
    method: "POST",
    contentType: "application/json",
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "experimental-cc-routine-2026-04-01",
    },
    body: JSON.stringify({ text }),
    throw: false,
  };
}

export function githubRequest(repo: string, token: string, a: JobRequest, e: Detection) {
  return {
    url: `https://api.github.com/repos/${repo.trim()}/actions/workflows/${WORKFLOW}/dispatches`,
    method: "POST",
    contentType: "application/json",
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({
      ref: "main",
      inputs: {
        auftrag: a.id,
        quelle: e.url ?? "",
        text: e.kind === "text" ? a.input.slice(0, 20000) : "",
        // Workflow inputs are strings; only an improvement job sends it, an older workflow would reject it (422).
        ...(a.improve ? { verbessern: "true" } : {}),
        // Likewise `hinweis`, and only with feedback.
        ...(hint(a) ? { hinweis: hint(a) } : {}),
      },
    }),
    throw: false,
  };
}

/** Evaluate the response: ok (with a session link for Claude) or a message in the UI language. */
export function evaluateResponse(
  processor: "claude" | "github",
  status: number,
  json: unknown,
): { ok: true; session?: string } | { ok: false; message: string } {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  if (status >= 200 && status < 300) {
    const url =
      typeof o.claude_code_session_url === "string" && o.claude_code_session_url.startsWith("https://claude.ai/")
        ? o.claude_code_session_url
        : undefined;
    return { ok: true, session: url };
  }
  const err = (o.error && typeof o.error === "object" ? o.error : {}) as Record<string, unknown>;
  const msg = (typeof err.message === "string" ? err.message : typeof o.message === "string" ? o.message : "").slice(
    0,
    160,
  );
  const texts: Record<number, string> =
    processor === "claude"
      ? {
          400: /paus/i.test(msg) ? tr("routineOff") : tr("claudeRejected"),
          401: tr("claude401"),
          403: tr("claude403"),
          404: tr("claude404"),
          429: tr("claude429"),
        }
      : {
          401: tr("github401"),
          403: tr("github403"),
          404: tr("github404"),
          422: tr("github422"),
        };
  // A workflow without the input `verbessern` or `hinweis` (contract before 0.9) answers 422 "Unexpected inputs provided".
  if (processor === "github" && status === 422 && /unexpected inputs?/i.test(msg)) texts[422] = tr("github422Improve");
  const base = texts[status] ?? (status >= 500 ? tr("serviceDown") : tr("httpError", { status }));
  return { ok: false, message: msg && status !== 401 ? `${base} (${msg})` : base };
}
