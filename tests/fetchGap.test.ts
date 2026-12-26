// Why a run is partial (#704): a short code on the outcome, worded in the line of the run; a mere hint about next week is no partial run.
import { describe, expect, it } from "vitest";
import { FetchFailure } from "../src/chains/types";
import { fetchAldiOffers } from "../src/chains/aldiNord";
import { entryText, failedOutcome, type RunEntry } from "../src/fetchStatus";
import { mergeRun } from "../src/fetchMerge";
import { many, outcome, run, WEEK } from "./fetchMergeHelpers";

describe("the reason of a partial run", () => {
  it("is a code on the outcome of a limit or a cancel", () => {
    expect(failedOutcome(new FetchFailure("limit", "x"), []).gap).toBe("limit");
    expect(failedOutcome(new FetchFailure("cancelled", "x"), []).gap).toBe("cancelled");
    expect(failedOutcome(new FetchFailure("blocked", "x"), [])).not.toHaveProperty("gap");
  });

  it("reaches the line of the chain, from the offers or the regular part", () => {
    const offers = outcome({ status: "partial", gap: "unreadable", products: many(6), week: WEEK });
    expect(mergeRun("", run({ offers })).entry.gap).toBe("unreadable");
    const regular = outcome({ status: "partial", gap: "limit", products: many(6) });
    expect(mergeRun("", run({ regular })).entry.gap).toBe("limit");
  });

  const entry = (gap?: RunEntry["gap"]): RunEntry => ({
    name: "Penny",
    outcome: { status: "partial", products: [], urls: [] },
    offers: 771,
    regular: 0,
    ...(gap ? { gap } : {}),
  });

  it("is worded briefly in both languages", () => {
    expect(entryText(entry("unreadable"), "de")).toBe(
      "Penny: 771 Angebote, unvollständig (einzelne Seiten nicht lesbar)",
    );
    expect(entryText(entry("limit"), "en")).toBe("Penny: 771 offers, incomplete (limit of one fetch reached)");
    expect(entryText(entry(), "de")).toBe("Penny: 771 Angebote, unvollständig (nicht alles gelesen)");
  });
});

describe("Aldi Nord's page of next week", () => {
  it("that cannot be read is a note, not a partial run", async () => {
    const { normalWeek } = await import("./chains/aldiNordFixtures");
    const get = async (url: string) => {
      if (url.includes("vorschau")) throw new FetchFailure("offline", "down");
      return { status: 200, text: normalWeek(), headers: {}, bytes: 1 };
    };
    const out = await fetchAldiOffers(get, "2026-12-09");
    expect(out.status).toBe("ok");
    expect(out.note).toMatch(/preview page was not read/);
  });
});
