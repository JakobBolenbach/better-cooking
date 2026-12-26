// Wording of the box and the summary (#704): a day far ahead is a date, and the sentence about the earlier prices names the chains it means.
import { describe, expect, it } from "vitest";
import { barModel } from "../src/fetchBar";
import { summarizeRun, type RunEntry } from "../src/fetchStatus";
import { formatCatalog } from "../src/priceCatalogWrite";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
const note = (from: string, fetched: string): string =>
  formatCatalog(
    {
      header: {
        chain: "aldi-nord",
        format: "chain",
        fetched,
        week: { from, until: from },
        sources: [],
        misses: [],
      },
      offers: [],
      regular: [],
    },
    "Aldi Nord",
    "en",
  );
const down = (name: string, extra: Partial<RunEntry> = {}): RunEntry => ({
  name,
  outcome: { status: "offline", products: [], urls: [] },
  offers: 0,
  regular: 0,
  why: "offline",
  ...extra,
});

describe("offers that start on a coming day", () => {
  it("are marked as far when the day is more than 6 days away, so that a date is written", () => {
    const at = (today: string) => barModel(STORES, { "aldi-nord": note("2026-12-14", "2026-12-07") }, today).pending[0];
    expect(at("2026-12-07")).toMatchObject({ far: true });
    expect(at("2026-12-08")).not.toHaveProperty("far");
  });
});

describe("the sentence about the earlier prices", () => {
  it("names whose prices stay instead of 'the others'", () => {
    const text = summarizeRun([down("Penny", { expired: true }), down("Lidl")], "de");
    expect(text).toContain("Die bisherigen Preise von Lidl bleiben.");
    expect(text).not.toContain("übrigen");
  });
});
