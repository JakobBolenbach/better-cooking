// Wording of the box and the summary (#704): the sentence about the earlier prices names the chains it means.
import { describe, expect, it } from "vitest";
import { summarizeRun, type RunEntry } from "../src/fetchStatus";

const down = (name: string, extra: Partial<RunEntry> = {}): RunEntry => ({
  name,
  outcome: { status: "offline", products: [], urls: [] },
  offers: 0,
  regular: 0,
  why: "offline",
  ...extra,
});

describe("the sentence about the earlier prices", () => {
  it("names whose prices stay instead of 'the others'", () => {
    const text = summarizeRun([down("Penny", { expired: true }), down("Lidl")], "de");
    expect(text).toContain("Die bisherigen Preise von Lidl bleiben.");
    expect(text).not.toContain("übrigen");
  });
});
