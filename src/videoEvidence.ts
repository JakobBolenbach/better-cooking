// The evidence check (ADR 0011, issue #222): the AI that watched a video returns, per step, whether it saw the step,
// heard it or assumed it, and this code decides what the note says. A step ends with `(Video m:ss)` only if it was seen
// or heard AND the timestamp is valid (m:ss, within the video's length); anything else is an assumption with a reason.
// The input is untrusted (it comes from an AI that read a third-party video): every value is checked, capped and
// defused. The video's length is NOT part of the input: the caller passes it separately (the routine knows it), and
// without it no timestamp can be proven, so every step is an assumption. Pure, no Obsidian: the plugin uses it, and
// scripts/build-evidence-check.mjs bundles it into the standalone copy that the processor's routine runs. Schema in
// docs/import-contract.md. Tested in tests/videoEvidence.test.ts.
import { cleanTitle, cutText, defuseInline, escapeStart } from "./lineEscape";
import { formatTimestamp, parseTimestamp, stripMarkers } from "./evidenceMarkers";
import type { NoteLang } from "./noteFormat";

export type EvidenceKind = "seen" | "heard" | "assumed";

export const MAX_STEPS = 80;
export const MAX_TEXT = 600;
export const MAX_TITLE = 80;
export const MAX_WHY = 160;

/** What the AI returns. `title` is the short bold title of the step, `text` what to do. */
export interface EvidenceInput {
  steps: { title?: string; text: string; kind: EvidenceKind; at?: string; why?: string }[];
}

export interface EvidenceOptions {
  lang?: NoteLang;
  /** Length of the video in seconds, from the routine. Without it every step is an assumption. */
  durationSec?: number;
}

export interface EvidenceCounts {
  /** Steps in the result. */
  total: number;
  assumed: number;
  seen: number;
  heard: number;
  /** Entries left out: no text, not an object, or beyond the cap. */
  dropped: number;
}

export interface EvidenceResult {
  /** The step with its marker, in order, to be written as `N. <step>`: safe at the start of that line. */
  steps: string[];
  counts: EvidenceCounts;
  /** The video length the timestamps were checked against; null if none was given. */
  durationSec: number | null;
}

const FALLBACK_WHY: Record<NoteLang, { gone: string; none: string }> = {
  de: { gone: "Zeitangabe fehlt oder passt nicht zum Video", none: "nicht im Video belegt" },
  en: { gone: "timestamp missing or outside the video", none: "not shown in the video" },
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * One line of untrusted text: invisible characters out, all white space one space, then the markers out, then
 * defused, cut at `max`. The markers go before the defusing: text around a marker can be glue that the defusing would
 * only break after the removal (`<(Video 0:01)iframe>` must not become `<iframe>`).
 */
function clean(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const t = cutText(v, max * 4)
    .replace(/\p{Cf}+/gu, "")
    .replace(/\s+/g, " ");
  return cutText(defuseInline(stripMarkers(t)), max).trim();
}

/** A leading list number, marker or checkbox the AI added: the routine writes the number itself. */
function noLead(s: string): string {
  let t = s;
  for (let prev = ""; prev !== t;) {
    prev = t;
    t = t.replace(/^(\d+[.)]|[-*•+])(\s+|$)/, "").replace(/^\[[ xX/-]\](\s+|$)/, "");
  }
  return t;
}

/** A reason sits inside the marker's brackets, so no brackets of its own. */
const cleanWhy = (v: unknown): string => clean(v, MAX_WHY).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();

const kindOf = (v: unknown): EvidenceKind => (v === "seen" || v === "heard" ? v : "assumed");

/** A bold title at the start of a text, `**Kneten (5 Min.):** …` or `**Kneten**: …`, with what follows it. */
const BOLD_LEAD = /^\*\*([^*]+?)(?::\*\*|\*\*:)\s*(.+)$/;

/** The edges of a cleaned title: no list lead, no colon at the end (the line adds its own), nothing inside is touched. */
const edgeTitle = (s: string): string => cutText(noLead(s).replace(/:+$/, "").trim(), MAX_TITLE).trim();

/** The step as the line it becomes: bold title if there is one, else the text made safe at the line start. */
function lineOf(entry: Record<string, unknown>): string {
  let rawText = typeof entry.text === "string" ? entry.text : "";
  let rawTitle = typeof entry.title === "string" ? entry.title : "";
  const lead = rawTitle.trim() ? null : BOLD_LEAD.exec(cutText(rawText, MAX_TEXT * 4).trimStart());
  if (lead) {
    rawTitle = lead[1];
    rawText = lead[2];
  }
  const text = noLead(clean(rawText, MAX_TEXT));
  if (!text) return "";
  // The stars and the colon of a title go BEFORE the cleaning, so that the cleaning (which removes the markers, then
  // defuses) is the last thing that touches the inside of the text; afterwards only the edges are trimmed.
  const title = edgeTitle(clean(cleanTitle(rawTitle), MAX_TITLE));
  return title ? `**${title}:** ${text}` : escapeStart(text);
}

export function evidenceCheck(input: unknown, options: EvidenceOptions = {}): EvidenceResult {
  const lang = options.lang ?? "de";
  const raw = isRecord(input) && Array.isArray(input.steps) ? input.steps : [];
  const d = options.durationSec;
  const duration = typeof d === "number" && Number.isFinite(d) && d > 0 ? Math.floor(d) : undefined;
  const counts: EvidenceCounts = { total: 0, assumed: 0, seen: 0, heard: 0, dropped: 0 };
  const steps: string[] = [];
  for (const entry of raw) {
    const line = isRecord(entry) && steps.length < MAX_STEPS ? lineOf(entry) : "";
    if (!isRecord(entry) || !line) {
      counts.dropped++;
      continue;
    }
    const kind = kindOf(entry.kind);
    const sec = kind === "assumed" || duration === undefined ? undefined : parseTimestamp(entry.at);
    if (sec !== undefined && sec <= (duration ?? 0)) {
      steps.push(`${line} (Video ${formatTimestamp(sec)})`);
      counts[kind as "seen" | "heard"]++;
    } else {
      // A downgraded step says why in the plugin's words, never in the AI's: it claimed more than it could show.
      const reason =
        (kind === "assumed" && cleanWhy(entry.why)) || FALLBACK_WHY[lang][kind === "assumed" ? "none" : "gone"];
      steps.push(`${line} (${lang === "de" ? "Annahme" : "Assumption"}: ${reason})`);
      counts.assumed++;
    }
    counts.total++;
  }
  return { steps, counts, durationSec: duration ?? null };
}
