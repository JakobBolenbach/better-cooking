import { beforeAll, describe, expect, it } from "vitest";
import { setLanguage } from "../src/i18n";
import { SYNC_WAIT_MS, orphanWait, recheckIn, sameSourceNote, waitSpan } from "../src/improveWait";

const HOUR = 3_600_000;

describe("orphanWait: a proposal without a note (#156, #171)", () => {
  const T0 = 1_000_000_000;
  /** The job as this device knows it: none, open, failed, timed out (end written), or past its time limit. */
  const JOBS = {
    unknown: () => undefined,
    // Started a minute ago, whenever it is looked at.
    open: (now: number) => ({ since: now - 60_000 }),
    failed: (now: number) => ({ since: now - 60_000, error: "Abgelehnt" }),
    failedKey: (now: number) => ({ since: now - 60_000, errorKey: "noImprovementArrived" as const }),
    timedOut: (now: number) => ({ since: now - 60_000, timedOut: true as const }),
    expired: (now: number) => ({ since: now - 2 * HOUR }),
  };
  type Known = keyof typeof JOBS;
  const cases: [string, Known, { age: number; sameSource: boolean }, "waiting" | "diverged" | "orphan"][] = [
    ["unknown, young, no note with the source", "unknown", { age: 3 * 60_000, sameSource: false }, "waiting"],
    ["unknown, young, a note with the same source", "unknown", { age: 3 * 60_000, sameSource: true }, "waiting"],
    ["unknown, just under the waiting time", "unknown", { age: SYNC_WAIT_MS - 1, sameSource: true }, "waiting"],
    [
      "unknown, waiting time over, no note with the source",
      "unknown",
      { age: SYNC_WAIT_MS, sameSource: false },
      "orphan",
    ],
    [
      "unknown, waiting time over, a note with the same source",
      "unknown",
      { age: SYNC_WAIT_MS, sameSource: true },
      "diverged",
    ],
    ["open here, young, same source", "open", { age: HOUR, sameSource: true }, "waiting"],
    [
      "open here, old, same source: waits until the job is over",
      "open",
      { age: 3 * 24 * HOUR, sameSource: true },
      "waiting",
    ],
    ["open here, old, no note with the source", "open", { age: 3 * 24 * HOUR, sameSource: false }, "orphan"],
    ["failed here, young, same source: no need to wait", "failed", { age: 3 * 60_000, sameSource: true }, "diverged"],
    ["failed (key) here, young, same source", "failedKey", { age: 3 * 60_000, sameSource: true }, "diverged"],
    ["timed out here, young, same source", "timedOut", { age: 3 * 60_000, sameSource: true }, "diverged"],
    ["past its time limit, young, same source", "expired", { age: 3 * 60_000, sameSource: true }, "diverged"],
    [
      "failed here, young, no note: waits like an unknown one",
      "failed",
      { age: 3 * 60_000, sameSource: false },
      "waiting",
    ],
    ["failed here, old, no note: an orphan", "failed", { age: 3 * 24 * HOUR, sameSource: false }, "orphan"],
    ["failed here, old, same source", "failed", { age: 3 * 24 * HOUR, sameSource: true }, "diverged"],
  ];
  it.each(cases)("%s", (_name, known, c, expected) => {
    const now = T0 + c.age;
    expect(orphanWait({ now, firstSeen: T0, job: JOBS[known](now), sameSource: c.sameSource })).toBe(expected);
  });
});

describe("waitSpan: since when and until when at most", () => {
  const time = (t: number) => new Date(t).toLocaleString("de-DE", { hour: "2-digit", minute: "2-digit" });
  beforeAll(() => setLanguage("de"));
  it("says the waited time in minutes, then in hours and minutes", () => {
    const first = new Date(2026, 10, 28, 10, 0).getTime();
    expect(waitSpan(first + 5 * 60_000, first).since).toBe("5 Min.");
    expect(waitSpan(first + 135 * 60_000, first).since).toBe("2 Std. 15 Min.");
    expect(waitSpan(first - 1000, first).since).toBe("0 Min.");
  });
  it("gives the end of the waiting time: only the time on the same day, the weekday otherwise", () => {
    const first = new Date(2026, 10, 28, 10, 0).getTime();
    const end = first + SYNC_WAIT_MS;
    expect(waitSpan(first, first).until).toContain(time(end));
    // 24 hours later it is the next day: the weekday comes first.
    expect(waitSpan(first, first).until).toMatch(/^\p{L}+\.?,? /u);
    const late = new Date(2026, 10, 28, 0, 30).getTime();
    expect(waitSpan(late, late).until).toMatch(/^\p{L}/u);
    const sameDay = new Date(2026, 10, 28, 10, 0).getTime();
    expect(waitSpan(sameDay + SYNC_WAIT_MS, sameDay).until).toBe(time(sameDay + SYNC_WAIT_MS));
  });
});

describe("sameSourceNote", () => {
  const notes = [
    { path: "R/A.md", source: "https://other.example/x" },
    { path: "R/B.md", source: "https://www.instagram.com/reel/ABC123/?igsh=xyz" },
    { path: "R/C.md" },
  ];
  it("compares the normalized source like the duplicate check (tracking and the reel/post path do not matter)", () => {
    expect(sameSourceNote("https://www.instagram.com/p/ABC123/", notes)?.path).toBe("R/B.md");
  });
  it("skips translations and failure notes of the same source", () => {
    const same = "https://example.org/r";
    const notes = [
      { path: "R/T.md", source: same, translation: "Rezept" },
      { path: "R/F.md", source: same, importState: "fehler" },
      { path: "R/Ok.md", source: same, importState: "fertig" },
    ];
    expect(sameSourceNote(same, notes)?.path).toBe("R/Ok.md");
    expect(sameSourceNote(same, notes.slice(0, 2))).toBeUndefined();
  });
  it("finds nothing for another source, an empty one or one that is no address", () => {
    expect(sameSourceNote("https://www.instagram.com/p/ZZZ999/", notes)).toBeUndefined();
    expect(sameSourceNote(undefined, notes)).toBeUndefined();
    expect(sameSourceNote("kein Link", [{ source: "kein Link" }])).toBeUndefined();
  });
});

describe("recheckIn", () => {
  it("looks again when the waiting time ends, but at least every ten minutes", () => {
    expect(recheckIn(0, 0)).toBe(10 * 60_000);
    expect(recheckIn(SYNC_WAIT_MS - 5000, 0)).toBe(6000);
    expect(recheckIn(SYNC_WAIT_MS + HOUR, 0)).toBe(1000);
  });
});
