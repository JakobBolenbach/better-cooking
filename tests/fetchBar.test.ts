import { describe, expect, it } from "vitest";
import { barModel, needsFetch, shortDay, weekdayOf } from "../src/fetchBar";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const STORES =
  "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Penny\n- Chain: penny\n\n## Rewe\n- Chain: rewe\n\n## Lidl\n";
const note = (header: Partial<PriceCatalog["header"]>): string =>
  formatCatalog(
    { header: { chain: "aldi-nord", sources: [], misses: [], ...header }, offers: [], regular: [] },
    "Aldi",
    "en",
  );

describe("the bar's model", () => {
  it("counts the stores with a chain and the ones a run can fetch (no market, unknown chain: not)", () => {
    const m = barModel(STORES, {}, "2026-12-02");
    expect(m).toMatchObject({ withChain: 3, fetchable: 1, missing: ["Aldi"] });
    expect(needsFetch(m)).toBe(true);
  });
  it("fresh offers need nothing", () => {
    const m = barModel(
      STORES,
      { aldi: note({ fetched: "2026-12-01", week: { from: "2026-11-30", until: "2026-12-06" } }) },
      "2026-12-02",
    );
    expect(m.missing).toEqual([]);
    expect(needsFetch(m)).toBe(false);
  });
  it("offers of a past week give the banner data", () => {
    const m = barModel(
      STORES,
      { aldi: note({ fetched: "2026-11-24", week: { from: "2026-11-23", until: "2026-11-29" } }) },
      "2026-12-02",
    );
    expect(m.stale).toEqual({ week: { from: "2026-11-23", until: "2026-11-29" }, since: "2026-11-30" });
  });
  it("a damaged note is damaged, not missing (the plan says the same, so the bar names it apart)", () => {
    const damaged = note({ fetched: "2026-12-01" }).replace("offers: 0", "offers: 3");
    const m = barModel(STORES, { aldi: damaged }, "2026-12-02");
    expect(m).toMatchObject({ missing: [], damaged: ["Aldi"] });
    expect(needsFetch(m)).toBe(true);
  });
  it("a refusal shows as paused", () => {
    const m = barModel(STORES, { aldi: note({ attempt: { day: "2026-12-01", result: "blocked" } }) }, "2026-12-02");
    expect(m.paused).toEqual([{ name: "Aldi", until: "2026-12-08" }]);
    expect(m.staleNoWeek).toBe(true);
  });
  it("a market that is not in the chain's list is named on its own: not stale, not missing, no reason for the red bar", () => {
    const stores =
      "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555555 · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n";
    const text = formatCatalog(
      {
        header: {
          chain: "penny",
          market: "555555",
          region: "12A-03-45",
          attempt: { day: "2026-12-01", result: "unlisted" },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [],
      },
      "Penny",
      "en",
    );
    const m = barModel(stores, { penny: text }, "2026-12-02");
    expect(m).toMatchObject({
      fetchable: 1,
      unlisted: ["Penny"],
      missing: [],
      damaged: [],
      paused: [],
      staleNoWeek: false,
    });
    expect(needsFetch(m)).toBe(false);
    // chosen again (another market) or a note of another market: it is not that market's state
    const other = stores.replace("555555", "100001");
    expect(barModel(other, { penny: text }, "2026-12-02").unlisted).toEqual([]);
  });
  it("writes days short and the weekday in the language", () => {
    expect(shortDay("2026-11-30", "de")).toBe("30.11.");
    expect(shortDay("2026-11-30", "en")).toBe("30 Nov");
    expect(weekdayOf("2026-11-30", "de")).toBe("Montag");
    expect(weekdayOf("2026-11-30", "en")).toBe("Monday");
  });
});
