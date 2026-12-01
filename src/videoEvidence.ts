// The evidence check (ADR 0011, issue #222): the AI that watched a video returns, per step, whether it saw the step,
// heard it or assumed it, and this code decides what the note says. A step ends with `(Video m:ss)` only if it was seen
// or heard AND the timestamp is valid (m:ss, within the video); anything else is an assumption with a reason. The input
// is untrusted (it comes from an AI that read a third-party video): every value is checked, capped and defused.
// Pure, no Obsidian: the plugin uses it, and scripts/build-evidence-check.mjs bundles it into the standalone copy that
// the processor's routine runs. Schema in docs/import-contract.md. Tested in tests/videoEvidence.test.ts.
import { defuseInline } from "./lineEscape";
import { formatTimestamp, parseTimestamp, stripMarkers } from "./evidenceMarkers";
import type { NoteLang } from "./noteFormat";

export type EvidenceKind = "seen" | "heard" | "assumed";

export const MAX_STEPS = 80;
export const MAX_TEXT = 600;
export const MAX_WHY = 160;

/** What the routine hands over: the AI's evidence per step and, from the routine itself, the video's length. */
export interface EvidenceInput {
  steps: { text: string; kind: EvidenceKind; at?: string; why?: string }[];
  /** Length of the video in seconds. Without it a timestamp can only be checked for its form. */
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
  /** The step text with its marker, in order. One line each, without a list number. */
  steps: string[];
  counts: EvidenceCounts;
  /** True if the video's length was known and every timestamp was checked against it. */
  durationChecked: boolean;
}

const FALLBACK_WHY: Record<NoteLang, { gone: string; none: string }> = {
  de: { gone: "Zeitangabe fehlt oder passt nicht zum Video", none: "nicht im Video belegt" },
  en: { gone: "timestamp missing or outside the video", none: "not shown in the video" },
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** One short line of untrusted text: defused, markers and brackets of the marker syntax out, cut at `max`. */
function clean(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const t = defuseInline(stripMarkers(v.slice(0, max * 4)));
  return t.slice(0, max).trim();
}

/** A reason sits inside the marker's brackets, so no brackets of its own. */
const cleanWhy = (v: unknown): string => clean(v, MAX_WHY).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();

const kindOf = (v: unknown): EvidenceKind => (v === "seen" || v === "heard" ? v : "assumed");

export function evidenceCheck(input: unknown, lang: NoteLang = "de"): EvidenceResult {
  const raw = isRecord(input) && Array.isArray(input.steps) ? input.steps : [];
  const d = isRecord(input) ? input.durationSec : undefined;
  const duration = typeof d === "number" && Number.isFinite(d) && d > 0 ? Math.floor(d) : undefined;
  const counts: EvidenceCounts = { total: 0, assumed: 0, seen: 0, heard: 0, dropped: 0 };
  const steps: string[] = [];
  for (const entry of raw) {
    const text = isRecord(entry) && steps.length < MAX_STEPS ? clean(entry.text, MAX_TEXT) : "";
    if (!isRecord(entry) || !text) {
      counts.dropped++;
      continue;
    }
    const kind = kindOf(entry.kind);
    const sec = kind === "assumed" ? undefined : parseTimestamp(entry.at);
    const inside = sec !== undefined && (duration === undefined || sec <= duration);
    const why = cleanWhy(entry.why);
    if (inside) {
      steps.push(`${text} (Video ${formatTimestamp(sec)})`);
      counts[kind as "seen" | "heard"]++;
    } else {
      const reason = why || (kind === "assumed" ? FALLBACK_WHY[lang].none : FALLBACK_WHY[lang].gone);
      steps.push(`${text} (${lang === "de" ? "Annahme" : "Assumption"}: ${reason})`);
      counts.assumed++;
    }
    counts.total++;
  }
  return { steps, counts, durationChecked: duration !== undefined };
}
