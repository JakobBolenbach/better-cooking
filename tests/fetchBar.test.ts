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
  it("the pause is the current market's: a note of another market pauses nothing", () => {
    const header = { chain: "penny", market: "555555", attempt: { day: "2026-12-01", result: "blocked" as const } };
    const text = formatCatalog(
      { header: { ...header, sources: [], misses: [] }, offers: [], regular: [] },
      "Penny",
      "en",
    );
    const stores = (id: string) =>
      `# Stores\n\n## Penny\n- Chain: penny\n- Market: ${id} · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n`;
    expect(barModel(stores("555555"), { penny: text }, "2026-12-02").paused).toEqual([
      { name: "Penny", until: "2026-12-08" },
    ]);
    expect(barModel(stores("100001"), { penny: text }, "2026-12-02").paused).toEqual([]);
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
  it("the way the bar names ends the hint: the store removed and a market chosen again is a new store that is only missing", () => {
    const old =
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
    expect(barModel(old, { penny: text }, "2026-12-02").unlisted).toEqual(["Penny"]);
    const again =
      "# Stores\n\n## Penny Köln\n- Chain: penny\n- Market: 100001 · Penny, Weg 1, 50667 Köln\n- Region: 12A-03-45\n";
    expect(barModel(again, { penny: text }, "2026-12-02")).toMatchObject({ unlisted: [], missing: ["Penny Köln"] });
  });
  it("a Penny market without a postcode in its label is named apart: not fetchable, not missing, nothing to fetch", () => {
    const stores =
      "# Stores\n\n## Penny\n- Chain: penny\n- Market: 530027 · Penny Hasporter Damm, Delmenhorst\n- Region: 12A-03-45\n";
    const m = barModel(stores, {}, "2026-12-02");
    expect(m).toMatchObject({ withChain: 1, fetchable: 0, noPostcode: ["Penny"], missing: [], unlisted: [] });
    expect(needsFetch(m)).toBe(false);
    // with a postcode it is an ordinary fetchable store
    const fixed = stores.replace("Damm, Delmenhorst", "Damm, 27749 Delmenhorst");
    expect(barModel(fixed, {}, "2026-12-02")).toMatchObject({ fetchable: 1, noPostcode: [], missing: ["Penny"] });
  });
  it("writes days short and the weekday in the language", () => {
    expect(shortDay("2026-11-30", "de")).toBe("30.11.");
    expect(shortDay("2026-11-30", "en")).toBe("30 Nov");
    expect(weekdayOf("2026-11-30", "de")).toBe("Montag");
    expect(weekdayOf("2026-11-30", "en")).toBe("Monday");
  });
});
