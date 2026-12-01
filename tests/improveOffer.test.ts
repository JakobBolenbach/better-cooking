// The rules around "Improve with …" and the line for a failed start (#171, src/improveOffer.ts).
import { describe, expect, it } from "vitest";
import { canImprove, cardFor, failedStart, markPage, shownError } from "../src/improveOffer";
import type { Orphan } from "../src/improveProposal";
import { chooseImproveProcessor, feedbackWays } from "../src/feedback";
import { tr } from "../src/i18n";
import type { Job, RecipeView } from "../src/types";

const job = (o: Partial<Job> = {}): Job => ({
  id: "rz-m1-0001",
  input: "https://example.org/r",
  kind: "webseite",
  since: Date.now(),
  processor: "claude",
  improve: true,
  ...o,
});

describe("chooseImproveProcessor", () => {
  const both = { claude: true, github: true };
  const cases: [string, Parameters<typeof chooseImproveProcessor>, "claude" | "github" | null][] = [
    ["Claude when both are set up and nothing is chosen", ["auto", both], "claude"],
    ["the chosen GitHub when both are set up", ["github", both], "github"],
    ["the chosen Claude", ["claude", both], "claude"],
    ["GitHub if only GitHub is set up", ["auto", { claude: false, github: true }], "github"],
    ["GitHub chosen but not set up: Claude", ["github", { claude: true, github: false }], "claude"],
    ["the own AI chosen: still the processor, the button needs none of the AI", ["ai", both], "claude"],
    ["none set up", ["auto", { claude: false, github: false }], null],
  ];
  it.each(cases)("%s", (_n, args, expected) => expect(chooseImproveProcessor(...args)).toBe(expected));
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

describe("failedStart: an improvement that ended without a result", () => {
  const NOW = 1_000_000_000_000;
  const at = (o: Partial<Job>) => job({ since: NOW - 60_000, ...o });
  const note = { job: "rz-m1-0001" };
  it("not started: the failed job of the note, with the reason", () => {
    expect(failedStart([at({ error: "Abgelehnt", processor: "github" })], { job: " rz-m1-0001 " }, NOW)).toEqual({
      job: "rz-m1-0001",
      processor: "github",
      kind: "notStarted",
      why: "Abgelehnt",
    });
  });
  it("timed out: the flag the starting device wrote, or the time limit that has passed (M4)", () => {
    const timedOut = { job: "rz-m1-0001", processor: "claude", kind: "timedOut", why: "" };
    expect(failedStart([at({ timedOut: true })], note, NOW)).toEqual(timedOut);
    expect(failedStart([at({ since: NOW - 3 * 3_600_000 })], note, NOW)).toEqual(timedOut);
  });
  it("nothing for a job that runs, that is another note's, dropped, in review, reserved, no improvement or without a note job", () => {
    const failed = at({ error: "x" });
    expect(failedStart([at({})], note, NOW)).toBeUndefined();
    expect(failedStart([failed], { job: "rz-other-0001" }, NOW)).toBeUndefined();
    expect(failedStart([{ ...failed, dropped: true }], note, NOW)).toBeUndefined();
    expect(failedStart([{ ...failed, review: { proposal: "a", target: "b" } }], note, NOW)).toBeUndefined();
    expect(failedStart([{ ...failed, starting: "s" }], note, NOW)).toBeUndefined();
    expect(failedStart([{ ...failed, improve: undefined }], note, NOW)).toBeUndefined();
    expect(failedStart([failed], {}, NOW)).toBeUndefined();
  });
  it("the real timeout (flag and key together, or the key alone) is a timeout, not a failed start (R1)", () => {
    for (const o of [
      { errorKey: "noImprovementArrived" as const, timedOut: true as const },
      { errorKey: "noImprovementArrived" as const },
    ])
      expect(failedStart([at(o)], note, NOW)).toMatchObject({ kind: "timedOut", why: "" });
    // Another known key is a failure with its own text.
    expect(failedStart([at({ errorKey: "importFailedNoReason" })], note, NOW)).toMatchObject({ kind: "notStarted" });
  });
  it("a proposal that was seen for the job means nothing ended without a result (R4)", () => {
    expect(failedStart([at({ error: "x" })], note, NOW, (id) => id === "rz-m1-0001")).toBeUndefined();
    expect(failedStart([at({ error: "x" })], note, NOW, () => false)).toMatchObject({ kind: "notStarted" });
  });
});

describe("shownError: no reason twice on the page (M6)", () => {
  const notStarted = { job: "j", processor: "claude" as const, kind: "notStarted" as const, why: "Abgelehnt" };
  it("takes the reason that the line says out of the note's error", () => {
    const said = tr("improveNotStarted", { why: "Abgelehnt" });
    expect(shownError({ importError: `Es fehlen Schritte. ${said}`, improveFailed: notStarted })).toBe(
      "Es fehlen Schritte.",
    );
    expect(shownError({ importError: said, improveFailed: notStarted })).toBeUndefined();
  });
  it("leaves the error alone without the line or when it says something else", () => {
    expect(shownError({ importError: "Es fehlen Schritte." })).toBe("Es fehlen Schritte.");
    expect(shownError({ importError: "Es fehlen Schritte.", improveFailed: notStarted })).toBe("Es fehlen Schritte.");
    expect(shownError({})).toBeUndefined();
  });
  it("the timeout reason goes whichever way the job ended (real timeout: flag and key)", () => {
    const f = failedStart([job({ since: Date.now() - 60_000, errorKey: "noImprovementArrived", timedOut: true })], {
      job: "rz-m1-0001",
    });
    const importError = `Es fehlen Schritte. ${tr("noImprovementArrived")}`;
    expect(shownError({ importError, improveFailed: f })).toBe("Es fehlen Schritte.");
  });
  it("timed out: the sentence of the time limit goes", () => {
    const f = { ...notStarted, kind: "timedOut" as const, why: "" };
    expect(shownError({ importError: `Es fehlen Schritte. ${tr("noImprovementArrived")}`, improveFailed: f })).toBe(
      "Es fehlen Schritte.",
    );
  });
});

describe("one choice of the processor for feedback and for 'Improve with …' (N3)", () => {
  const r = { path: "R/A.md", source: "https://example.org/r" };
  it("feedbackWays uses the same choice: the chosen GitHub wins over Claude", () => {
    const both = { ownAi: false, claude: true, github: true };
    expect(feedbackWays(r, both)).toMatchObject({ via: "processor", processor: "claude" });
    expect(feedbackWays(r, { ...both, chosen: "github" })).toMatchObject({ via: "processor", processor: "github" });
    expect(feedbackWays(r, { ...both, chosen: "none" })).toMatchObject({ via: "processor", processor: "claude" });
  });
});

describe("the page agrees with the card (#221)", () => {
  const PATH = "Rezepte/Linsensuppe.md";
  const card = (o: Partial<Orphan> = {}): Orphan => ({
    path: "Rezepte/Verbesserungen/rz-neu-0001.md",
    job: "rz-neu-0001",
    title: "Linsensuppe",
    kind: "diverged",
    note: { path: PATH, title: "Linsensuppe", job: "rz-alt-0000" },
    ...o,
  });
  const recipe = (o: object = {}) =>
    ({ path: PATH, job: "rz-alt-0000", importState: "offen", ...o }) as unknown as RecipeView;
  const mark = (orphans: Orphan[], jobs: Job[] = [], r = recipe()) =>
    markPage(
      [r],
      jobs,
      () => undefined,
      () => false,
      (path) => cardFor(orphans, path),
    )[0];

  it("cardFor finds a waiting or diverged card of this note path only", () => {
    expect(cardFor([card()], PATH)?.job).toBe("rz-neu-0001");
    expect(cardFor([card({ kind: "waiting" })], PATH)).toBeDefined();
    expect(cardFor([card()], "Rezepte/Anderes.md")).toBeUndefined();
    for (const kind of ["orphan", "invalid", "claimed", "failed", "gone"] as const)
      expect(cardFor([card({ kind })], PATH)).toBeUndefined();
    expect(cardFor([card({ note: undefined })], PATH)).toBeUndefined();
  });
  it("the page does not say 'no longer running' and points to the card's proposal", () => {
    const r = mark([card()]);
    expect(r.importError).toBeUndefined();
    expect(r.improveCard).toEqual({ proposal: card().path, viewable: true });
  });
  it("a waiting card is shown, but cannot be viewed yet", () => {
    expect(mark([card({ kind: "waiting" })]).improveCard).toEqual({ proposal: card().path, viewable: false });
  });
  it("without a card the page says it as before", () => {
    const r = mark([]);
    expect(r.importError).toBe(tr("improveStale"));
    expect(r.improveCard).toBeUndefined();
  });
  it("a card the note has moved on from (another auftrag than the card saw) is not attached", () => {
    expect(mark([card()], [], recipe({ job: "rz-hand-0002" })).improveCard).toBeUndefined();
    expect(mark([card()], [], recipe({ job: undefined })).improveCard).toBeUndefined();
  });
  it("a note without any auftrag gets the card of a note that had none", () => {
    const c = card({ note: { path: PATH, title: "Linsensuppe" } });
    expect(mark([c], [], recipe({ job: undefined, importState: "fertig" })).improveCard).toBeDefined();
    expect(mark([c], [], recipe({ job: "  ", importState: "fertig" })).improveCard).toBeDefined();
  });
  it("a note with an improvement running gets no card", () => {
    const run = job({ id: "rz-alt-0000" });
    const r = mark([card()], [run]);
    expect(r.improving).toBeDefined();
    expect(r.improveCard).toBeUndefined();
  });
  it("two cards for one note: diverged wins over waiting, whatever the order", () => {
    const w = card({ kind: "waiting", path: "w.md" });
    const d = card({ path: "d.md" });
    expect(cardFor([w, d], PATH)?.path).toBe("d.md");
    expect(cardFor([d, w], PATH)?.path).toBe("d.md");
  });
  it("'Improve with …' is not offered next to a card", () => {
    const r = { ...recipe({ source: "https://example.org/r" }), improveCard: { proposal: "p.md", viewable: true } };
    expect(canImprove({ ...r, importState: "fertig" }, [], "claude")).toBe(false);
  });
  it("a valid review of the note's own job keeps its banner and ignores the card (#146)", () => {
    const own = job({ id: "rz-alt-0000", review: { proposal: "p.md", target: PATH } });
    const r = mark([card()], [own]);
    expect(r.improvement).toBe("ready");
    expect(r.improveCard).toBeUndefined();
  });
});
