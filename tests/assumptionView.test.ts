// Where the steps the import added show (ADR 0011): calm box, warning box or quiet line, as tables.
import { describe, expect, it } from "vitest";
import { assumptionPlace, onlyAssumedSteps, type AssumptionView } from "../src/assumptionView";
import { setLanguage } from "../src/i18n";

setLanguage("en");
const A = { assumed: 1, total: 3, confirmed: false, others: false, stepsHash: "h" };
const view = (more: Partial<AssumptionView> = {}): AssumptionView => ({
  importState: "teilweise",
  importError: "1 of 3 steps assumed.",
  assumptions: A,
  ...more,
});

describe("onlyAssumedSteps", () => {
  it("is true for a partial import whose only reason are the added steps", () => {
    expect(onlyAssumedSteps(view())).toBe(true);
  });

  it.each([
    ["failed", { importState: "fehler" }],
    ["unknown", { importState: "kaputt" }],
    ["running", { importState: "offen" }],
    ["done", { importState: "fertig" }],
    ["no state", { importState: undefined }],
    ["other reasons", { assumptions: { ...A, others: true } }],
    ["another reason line", { importError: "Too long, cut. 1 of 3 steps assumed." }],
    ["confirmed", { assumptions: { ...A, confirmed: true } }],
    ["no added steps", { assumptions: undefined }],
  ])("is false: %s", (_, more) => {
    expect(onlyAssumedSteps(view(more))).toBe(false);
  });
});

describe("assumptionPlace", () => {
  it("only added steps: the calm box", () => {
    expect(assumptionPlace(view())).toEqual({ warn: false, part: "calm" });
  });

  it.each([
    ["an improvement runs", { improving: {} }],
    ["a proposal waits", { improvement: "ready" as const }],
    ["a proposal card waits", { improveCard: { proposal: "p", viewable: true } }],
    ["an improvement failed", { improveFailed: { kind: "timedOut" as const, processor: "claude" as const, why: "" } }],
    ["the check found something", { findings: ["x"] as unknown as AssumptionView["findings"] }],
  ])("another box on the page (%s): the quiet line", (_, more: object) => {
    expect(assumptionPlace(view(more))).toEqual({ warn: false, part: "quiet" });
  });

  it.each([["fehler"], ["kaputt"], ["offen"]])("state %s keeps its own box with the sentence in it", (importState) => {
    expect(assumptionPlace(view({ importState }))).toEqual({ warn: true, part: "warn" });
  });

  it("other reasons keep the warning box", () => {
    expect(assumptionPlace(view({ assumptions: { ...A, others: true } }))).toEqual({ warn: true, part: "warn" });
  });

  it("a note that says fertig: the quiet line", () => {
    expect(assumptionPlace(view({ importState: "fertig" }))).toEqual({ warn: false, part: "quiet" });
  });

  it("confirmed: the quiet note, beside the box of another reason if there is one", () => {
    const assumptions = { ...A, confirmed: true };
    expect(assumptionPlace(view({ importState: "fertig", assumptions }))).toEqual({ warn: false, part: "confirmed" });
    expect(assumptionPlace(view({ assumptions }))).toEqual({ warn: true, part: "confirmed" });
  });

  it("no added steps: only the box of the state", () => {
    expect(assumptionPlace(view({ assumptions: undefined }))).toEqual({ warn: true, part: "none" });
    expect(assumptionPlace(view({ assumptions: undefined, importState: "fertig" }))).toEqual({
      warn: false,
      part: "none",
    });
  });
});
