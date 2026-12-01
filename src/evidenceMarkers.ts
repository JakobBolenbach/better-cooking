// The evidence markers at the end of a step (ADR 0011): `(Video m:ss)` for a step seen or heard in the video,
// `(Annahme: <why>)` / `(Assumption: <why>)` for a step that is not from the source. Reading is the same for both note
// languages and accepts the legacy `(Annahme)` without a colon. A processor writes these markers, so everything read
// here is untrusted text. Pure functions without Obsidian, tested in tests/evidenceMarkers.test.ts.

/** Longest line the reader looks at. The patterns have no overlapping quantifiers; the cap bounds the work anyway. */
const MAX_LINE = 4000;

const ASSUMPTION = /\((?:Annahme|Assumption)(?::([^()]*))?\)/gi;
const VIDEO = /\(Video (\d{1,3}):([0-5]\d)\)/g;

/** "m:ss" with minutes up to 999 and seconds below 60; the seconds, or undefined. */
export function parseTimestamp(s: unknown): number | undefined {
  if (typeof s !== "string") return undefined;
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** Seconds as "m:ss". */
export const formatTimestamp = (sec: number): string => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

export interface Markers {
  /** The line carries an assumption marker (also the legacy one without a reason). */
  assumed: boolean;
  /** The reason of the first assumption marker, if it gives one. */
  why?: string;
  /** Second of the first video marker. */
  videoSec?: number;
}

/** The markers of one step line. A line with both an assumption and a video marker counts as assumed. */
export function readMarkers(line: string): Markers {
  const t = line.slice(0, MAX_LINE);
  const a = new RegExp(ASSUMPTION).exec(t);
  const v = new RegExp(VIDEO).exec(t);
  const why = a?.[1]?.trim();
  return {
    assumed: !!a,
    ...(why ? { why } : {}),
    ...(v ? { videoSec: Number(v[1]) * 60 + Number(v[2]) } : {}),
  };
}

/** The line without any marker, and without the space in front of it. */
export function stripMarkers(line: string): string {
  let t = line.slice(0, MAX_LINE);
  // Removing one marker can join the pieces around it into a new one: repeat until nothing changes.
  for (let prev = ""; prev !== t;) {
    prev = t;
    t = t.replace(ASSUMPTION, "").replace(VIDEO, "");
  }
  return t.replace(/\s+/g, " ").trim();
}
