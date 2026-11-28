// The rules around "Improve with …" and the line for a failed start (#171, src/improveOffer.ts).
import { describe, expect, it } from "vitest";
import { canImprove, failedStart, improveProcessor } from "../src/improveOffer";
import { tr } from "../src/i18n";
import type { Job } from "../src/types";

const job = (o: Partial<Job> = {}): Job => ({
  id: "rz-m1-0001",
  input: "https://example.org/r",
  kind: "webseite",
  since: 1,
  processor: "claude",
  improve: true,
  ...o,
});

describe("improveProcessor", () => {
  const both = { claude: true, github: true };
  const cases: [string, Parameters<typeof improveProcessor>, "claude" | "github" | null][] = [
    ["Claude when both are set up and nothing is chosen", ["auto", both], "claude"],
    ["the chosen GitHub when both are set up", ["github", both], "github"],
    ["the chosen Claude", ["claude", both], "claude"],
    ["GitHub if only GitHub is set up", ["auto", { claude: false, github: true }], "github"],
    ["GitHub chosen but not set up: Claude", ["github", { claude: true, github: false }], "claude"],
    ["the own AI chosen: still the processor, the button needs none of the AI", ["ai", both], "claude"],
    ["none set up", ["auto", { claude: false, github: false }], null],
  ];
  it.each(cases)("%s", (_n, args, expected) => expect(improveProcessor(...args)).toBe(expected));
});

describe("canImprove", () => {
  const r = { path: "R/A.md", source: "https://example.org/r", importState: "fertig", importVia: "page" as const };
  const yes = (over: object = {}, jobs: Job[] = [], p: "claude" | "github" | null = "claude") =>
    canImprove({ ...r, ...over }, jobs, p);
  it("is offered for a recipe read by the page, the rules, the own AI or with no way recorded", () => {
    for (const importVia of ["page", "rules", "ai", undefined]) expect(yes({ importVia })).toBe(true);
  });
  it("is offered for a note without a source (the processor gets its text)", () => {
    expect(yes({ source: undefined })).toBe(true);
  });
  it("is not offered when the processor read it: the way says so, or a job ID without fingerprint does", () => {
    expect(yes({ importVia: "processor" })).toBe(false);
    expect(yes({ importVia: undefined, job: "rz-x-0001", importHash: undefined })).toBe(false);
    expect(yes({ importVia: undefined, job: "rz-x-0001", importHash: "abc" })).toBe(true);
  });
  it("is not offered for a translation, an earlier version, a failure note or without a processor", () => {
    expect(yes({ translationOf: "R/B.md" })).toBe(false);
    expect(yes({ path: "R/Vorversionen/A.md" })).toBe(false);
    expect(yes({ importState: "fehler" })).toBe(false);
    expect(yes({}, [], null)).toBe(false);
  });
  it("is not offered while an improvement runs, waits for a look or is shown as running", () => {
    expect(yes({ job: "rz-m1-0001" }, [job()])).toBe(false);
    expect(yes({ job: "rz-m1-0001" }, [job({ review: { proposal: "R/V/x.md", target: "R/A.md" } })])).toBe(false);
    expect(yes({ improving: {} })).toBe(false);
    expect(yes({ improvement: "ready" })).toBe(false);
    expect(yes({ importState: "offen" })).toBe(false);
  });
  it("a failed or timed out earlier run does not hide it: the new run replaces it", () => {
    expect(yes({ job: "rz-m1-0001", importHash: "abc" }, [job({ error: "Abgelehnt" })])).toBe(true);
  });
});

describe("failedStart", () => {
  it("the failed improvement job of the note, with the reason", () => {
    expect(failedStart([job({ error: "Abgelehnt", processor: "github" })], { job: " rz-m1-0001 " })).toEqual({
      job: "rz-m1-0001",
      processor: "github",
      why: "Abgelehnt",
    });
  });
  it("nothing for a job that runs, that is another note's, dropped, in review, no improvement or without a note job", () => {
    const failed = job({ error: "x" });
    expect(failedStart([job()], { job: "rz-m1-0001" })).toBeUndefined();
    expect(failedStart([failed], { job: "rz-other-0001" })).toBeUndefined();
    expect(failedStart([{ ...failed, dropped: true }], { job: "rz-m1-0001" })).toBeUndefined();
    expect(failedStart([{ ...failed, review: { proposal: "a", target: "b" } }], { job: "rz-m1-0001" })).toBeUndefined();
    expect(failedStart([{ ...failed, improve: undefined }], { job: "rz-m1-0001" })).toBeUndefined();
    expect(failedStart([failed], {})).toBeUndefined();
  });
  it("a known error key is translated", () => {
    expect(failedStart([job({ errorKey: "noImprovementArrived" })], { job: "rz-m1-0001" })?.why).toBe(
      tr("noImprovementArrived"),
    );
  });
});
