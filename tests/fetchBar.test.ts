import { describe, expect, it } from "vitest";
import { barModel, needsFetch, shortDay, weekdayOf } from "../src/fetchBar";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n| Penny | Penny | | | | yes |\n| Rewe | Rewe | | | | yes |\n";
const note = (header: Partial<PriceCatalog["header"]>): string =>
  formatCatalog(
    { header: { chain: "aldi-nord", format: "chain", sources: [], misses: [], ...header }, offers: [], regular: [] },
    "Aldi Nord",
    "en",
  );
const pennyNote = (header: Partial<PriceCatalog["header"]>): string =>
  formatCatalog(
    { header: { chain: "penny", format: "chain", sources: [], misses: [], ...header }, offers: [], regular: [] },
    "Penny",
    "en",
  );

describe("the bar's model", () => {
  it("counts the chains in use and the ones a run can fetch (no market id, unknown chain: not)", () => {
    const m = barModel(STORES, {}, "2026-12-02");
    expect(m).toMatchObject({ withChain: 3, fetchable: 1, missing: ["Aldi Nord"] });
    expect(needsFetch(m)).toBe(true);
  });
  it("two stores of one chain are one entry", () => {
    const two =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi A | | | | yes |\n| Aldi Nord | Aldi B | | | | yes |\n";
    expect(barModel(two, {}, "2026-12-02")).toMatchObject({ withChain: 1, fetchable: 1, missing: ["Aldi Nord"] });
  });
  it("fresh offers need nothing", () => {
    const m = barModel(
      STORES,
      { "aldi-nord": note({ fetched: "2026-12-01", week: { from: "2026-11-30", until: "2026-12-06" } }) },
      "2026-12-02",
    );
    expect(m.missing).toEqual([]);
    expect(needsFetch(m)).toBe(false);
  });
  it("offers of a past week are of last week", () => {
    const m = barModel(
      STORES,
      { "aldi-nord": note({ fetched: "2026-11-24", week: { from: "2026-11-23", until: "2026-11-29" } }) },
      "2026-12-02",
    );
    expect(m.lastWeek).toEqual(["Aldi Nord"]);
  });
  describe("the bar mirrors what a tap would fetch (issue #610)", () => {
    const regular = Array.from({ length: 9 }, (_, i) => ({
      product: `Artikel ${i + 1}`,
      brand: "",
      price: 1 + i / 10,
      amount: "1 kg",
      unitPrice: "",
      seen: "2026-12-12",
      kind: "regular" as const,
      id: `a${i + 1}`,
      page: `/p/${i + 1}`,
    }));
    const referenceNote = (): string =>
      formatCatalog(
        {
          header: {
            chain: "aldi-nord",
            format: "chain",
            reference: true,
            sources: [],
            misses: [],
            attempt: { day: "2026-12-12", result: "ok" },
          },
          offers: [],
          regular,
        },
        "Aldi Nord",
        "en",
      );
    const REWE_STORES = "# Stores\n\n## Rewe\n- Chain: rewe\n- Market: 4040404 · Rewe, Weg 9, 50667 Köln\n";
    const reweNote = (offers: PriceCatalog["offers"], week?: { from: string; until: string }): string =>
      formatCatalog(
        {
          header: {
            chain: "rewe",
            format: "chain",
            sources: [],
            misses: [],
            fetched: "2026-12-11",
            ...(week ? { week } : {}),
          },
          offers,
          regular: [],
        },
        "Rewe",
        "en",
      );
    it("a chain in use whose note is only a reference note still shows a call to action: a tap fetches its offers", () => {
      const text = referenceNote();
      expect(text).toContain("reference: true");
      expect(text).toContain("offers: 0");
      expect(text).toContain("regular: 9");
      const m = barModel(STORES, { "aldi-nord": text }, "2026-12-12");
      expect(m).toMatchObject({ missing: [], damaged: [], noOffers: ["Aldi Nord"] });
      expect(needsFetch(m)).toBe(true);
    });
    it("so does a chain-wide Aldi Nord (its search failed, no stop) with a reference note", () => {
      const front = "---\nplace: Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n";
      const m = barModel(front, { "aldi-nord": referenceNote() }, "2026-12-12", { "aldi-nord": "failed" });
      expect(m.fetchable).toBe(1);
      expect(m.noOffers).toEqual(["Aldi Nord"]);
    });
    it("a chain proper with old offers is still stale, a missing note is still missing", () => {
      const old = note({ fetched: "2026-11-24", week: { from: "2026-11-23", until: "2026-11-29" } });
      expect(barModel(STORES, { "aldi-nord": old }, "2026-12-12").old).toEqual([
        { name: "Aldi Nord", until: "2026-11-29" },
      ]);
      const noWeek = note({ attempt: { day: "2026-12-12", result: "ok" } });
      expect(barModel(STORES, { "aldi-nord": noWeek }, "2026-12-12").missing).toEqual(["Aldi Nord"]);
      expect(barModel(STORES, {}, "2026-12-12").missing).toContain("Aldi Nord");
    });
    it("a chain without an offers page (REWE) is never stale, with or without offer rows of an earlier day", () => {
      const m = barModel(REWE_STORES, { rewe: reweNote([]) }, "2026-12-12");
      expect(m.fetchable).toBe(1);
      expect(m).toMatchObject({ noOffers: [], lastWeek: [], old: [] });
      // yesterday's day offers (the note's week is that one day): the next day they are past, and a tap would not fetch offers for REWE
      const day = { from: "2026-12-11", until: "2026-12-11" };
      const row = {
        product: "Milch",
        brand: "",
        price: 0.99,
        amount: "1 l",
        unitPrice: "",
        from: day.from,
        until: day.until,
        id: "o1",
      };
      const yesterday = barModel(REWE_STORES, { rewe: reweNote([row], day) }, "2026-12-14");
      expect(yesterday).toMatchObject({ noOffers: [], lastWeek: [], old: [] });
      expect(needsFetch(yesterday)).toBe(false);
    });
  });
  it("names the chains of last week, and apart those whose offers ended longer ago (#704)", () => {
    const week = { from: "2026-11-30", until: "2026-12-05" };
    const m = barModel(STORES, { "aldi-nord": note({ fetched: "2026-12-01", week }) }, "2026-12-09");
    expect(m).toMatchObject({ lastWeek: ["Aldi Nord"], old: [] });
    expect(needsFetch(m)).toBe(true);
    const later = barModel(STORES, { "aldi-nord": note({ fetched: "2026-12-01", week }) }, "2026-12-15");
    expect(later).toMatchObject({ lastWeek: [], old: [{ name: "Aldi Nord", until: "2026-12-05" }] });
  });
  it("offers that start on a coming day are named so, and are no reason for the red box (#704)", () => {
    const week = { from: "2026-12-07", until: "2026-12-12" };
    const m = barModel(STORES, { "aldi-nord": note({ fetched: "2026-12-06", week }) }, "2026-12-06");
    expect(m.pending).toEqual([{ name: "Aldi Nord", from: "2026-12-07" }]);
    expect(needsFetch(m)).toBe(false);
    const monday = barModel(STORES, { "aldi-nord": note({ fetched: "2026-12-06", week }) }, "2026-12-07");
    expect(monday).toMatchObject({ pending: [], early: ["Aldi Nord"] });
    expect(needsFetch(monday)).toBe(false);
  });
  it("a pause after a changed page is no reason for the red box while the old offers hold (#704)", () => {
    const changed = (week: { from: string; until: string }, fetched: string) =>
      note({ fetched, week, attempt: { day: "2026-12-07", result: "changed" } });
    const holds = barModel(
      STORES,
      { "aldi-nord": changed({ from: "2026-12-07", until: "2026-12-12" }, "2026-12-06") },
      "2026-12-08",
    );
    expect(holds.paused).toEqual([
      { name: "Aldi Nord", until: "2026-12-14", result: "changed", prices: "none", tap: "fetch" },
    ]);
    expect(holds).toMatchObject({ early: [], noOffers: [] });
    expect(needsFetch(holds)).toBe(false);
    const over = barModel(
      STORES,
      { "aldi-nord": changed({ from: "2026-11-30", until: "2026-12-05" }, "2026-12-01") },
      "2026-12-08",
    );
    expect(over.paused[0]).toMatchObject({ prices: "none" });
    expect(over.lastWeek).toEqual([]);
    expect(needsFetch(over)).toBe(false);
  });
  describe("which prices the plan uses for a paused chain (#717)", () => {
    const offer = {
      product: "Butter",
      brand: "",
      price: 1.49,
      amount: "250 g",
      unitPrice: "",
      from: "2026-12-21",
      until: "2026-12-26",
      id: "o-1",
    };
    const regular = {
      product: "Mehl",
      brand: "",
      price: 0.79,
      amount: "1 kg",
      unitPrice: "",
      seen: "2026-12-21",
      kind: "regular" as const,
      id: "r-1",
      page: "/p/1",
    };
    const prices = (rows: Partial<Pick<PriceCatalog, "offers" | "regular">>, today: string) => {
      const text = formatCatalog(
        {
          header: {
            chain: "aldi-nord",
            format: "chain",
            fetched: "2026-12-21T09:00",
            week: { from: "2026-12-21", until: "2026-12-26" },
            attempt: { day: "2026-12-26", result: "blocked" },
            sources: [],
            misses: [],
          },
          offers: [],
          regular: [],
          ...rows,
        },
        "Aldi Nord",
        "en",
      );
      return barModel(STORES, { "aldi-nord": text }, today).paused[0].prices;
    };
    it("offers on their last day still count", () => {
      expect(prices({ offers: [offer], regular: [regular] }, "2026-12-26")).toBe("offers");
    });
    it("the day after they ended, also a Sunday, only the regular prices count", () => {
      expect(prices({ offers: [offer], regular: [regular] }, "2026-12-27")).toBe("regular");
    });
    it("ended offers alone are no prices", () => {
      expect(prices({ offers: [offer] }, "2026-12-27")).toBe("none");
    });
  });
  it("a damaged note is damaged, not missing (the plan says the same, so the bar names it apart)", () => {
    const damaged = note({ fetched: "2026-12-01" }).replace("offers: 0", "offers: 3");
    const m = barModel(STORES, { "aldi-nord": damaged }, "2026-12-02");
    expect(m).toMatchObject({ missing: [], damaged: ["Aldi Nord"] });
    expect(needsFetch(m)).toBe(true);
  });
  it("a refusal shows as paused", () => {
    const m = barModel(
      STORES,
      { "aldi-nord": note({ attempt: { day: "2026-12-01", result: "blocked" } }) },
      "2026-12-02",
    );
    expect(m.paused).toEqual([
      { name: "Aldi Nord", until: "2026-12-08", result: "blocked", prices: "none", tap: "fetch" },
    ]);
    expect(m.missing).toEqual([]);
  });
  it("the pause is the chain's: a refusal answers for the host, so another market of the chain stays paused too", () => {
    const text = pennyNote({ market: "555555", attempt: { day: "2026-12-01", result: "blocked" } });
    const stores = (id: string) =>
      `# Stores\n\n## Penny\n- Chain: penny\n- Market: ${id} · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n`;
    expect(barModel(stores("555555"), { penny: text }, "2026-12-02").paused).toEqual([
      { name: "Penny", until: "2026-12-08", result: "blocked", prices: "none", tap: "fetch" },
    ]);
    expect(barModel(stores("100001"), { penny: text }, "2026-12-02").paused).toEqual([
      { name: "Penny", until: "2026-12-08", result: "blocked", prices: "none", tap: "fetch" },
    ]);
  });
  it("every market of the chain unlisted is named on its own (7 days): not stale, not missing, no reason for the red bar", () => {
    const stores =
      "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555555 · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n";
    const text = pennyNote({
      market: "555555",
      region: "12A-03-45",
      attempt: { day: "2026-12-01", result: "unlisted" },
      unlisted: [{ id: "555555", day: "2026-12-01" }],
    });
    const m = barModel(stores, { penny: text }, "2026-12-02");
    expect(m).toMatchObject({
      fetchable: 0,
      unlisted: ["Penny"],
      missing: [],
      damaged: [],
      paused: [],
      noOffers: [],
    });
    expect(needsFetch(m)).toBe(false);
    // another market of the chain is chosen (a stop added): the chain is fetchable again
    const other = stores + "\n## Penny Köln\n- Chain: penny\n- Market: 100001 · Penny, Weg 1, 50667 Köln\n";
    expect(barModel(other, { penny: text }, "2026-12-02")).toMatchObject({ unlisted: [], fetchable: 1 });
    // after 7 days the market is looked at again
    expect(barModel(stores, { penny: text }, "2026-12-08").unlisted).toEqual([]);
  });
  it("a Penny market without a postcode in its label is an ordinary fetchable chain", () => {
    const stores = "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555561 · Penny, Weg 9, Köln\n- Region: 12A-03-45\n";
    expect(barModel(stores, {}, "2026-12-02")).toMatchObject({ withChain: 1, fetchable: 1, missing: ["Penny"] });
  });
  it("writes days short and the weekday in the language", () => {
    expect(shortDay("2026-11-30", "de")).toBe("30.11.");
    expect(shortDay("2026-11-30", "en")).toBe("30 Nov");
    expect(weekdayOf("2026-11-30", "de")).toBe("Montag");
    expect(weekdayOf("2026-11-30", "en")).toBe("Monday");
  });
});

describe("a chain whose only row is on auto without a place", () => {
  const AUTO =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi Nord | | | | auto |\n";
  it("is named as idle (the place is missing) instead of vanishing quietly", () => {
    const m = barModel(AUTO, {}, "2026-12-02");
    expect(m).toMatchObject({ withChain: 0, idle: ["Aldi Nord"], idleRows: [] });
  });
  it("is not idle once the row says yes", () => {
    expect(barModel(AUTO.replace("auto |", "yes |"), {}, "2026-12-02").idle).toEqual([]);
  });
});

describe("the idle hint is for rows that cannot be measured, not for rows that are measured and far away", () => {
  const PLACE = '---\nplace: Köln\nplace-coordinates: "50.94, 6.96"\nradius: 10\n---\n';
  const row = (coords: string) =>
    `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi Nord | | ${coords} | | auto |\n`;
  it("an auto row outside the radius is no idle row: nothing is said", () => {
    const m = barModel(PLACE + row("48.14, 11.58"), {}, "2026-12-02");
    expect(m).toMatchObject({ idle: [], idleRows: [] });
  });
  it("an auto row inside the radius is in use", () => {
    expect(barModel(PLACE + row("50.95, 6.97"), {}, "2026-12-02")).toMatchObject({ withChain: 1, idle: [] });
  });
  it("an auto row without coordinates, with a place, says the row has to be added again, never to set it to yes", () => {
    expect(barModel(PLACE + row(""), {}, "2026-12-02")).toMatchObject({ idle: [], idleRows: ["Aldi Nord"] });
  });
  it("an auto row with coordinates but no place asks for the place", () => {
    expect(barModel(row("48.14, 11.58"), {}, "2026-12-02")).toMatchObject({ idle: ["Aldi Nord"], idleRows: [] });
  });
});
