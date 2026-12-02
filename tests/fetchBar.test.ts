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
  it("offers of a past week give the banner data", () => {
    const m = barModel(
      STORES,
      { "aldi-nord": note({ fetched: "2026-11-24", week: { from: "2026-11-23", until: "2026-11-29" } }) },
      "2026-12-02",
    );
    expect(m.stale).toEqual({ week: { from: "2026-11-23", until: "2026-11-29" }, since: "2026-11-30" });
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
    expect(m.paused).toEqual([{ name: "Aldi Nord", until: "2026-12-08" }]);
    expect(m.staleNoWeek).toBe(true);
  });
  it("the pause is the chain's: a refusal answers for the host, so another market of the chain stays paused too", () => {
    const text = pennyNote({ market: "555555", attempt: { day: "2026-12-01", result: "blocked" } });
    const stores = (id: string) =>
      `# Stores\n\n## Penny\n- Chain: penny\n- Market: ${id} · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n`;
    expect(barModel(stores("555555"), { penny: text }, "2026-12-02").paused).toEqual([
      { name: "Penny", until: "2026-12-08" },
    ]);
    expect(barModel(stores("100001"), { penny: text }, "2026-12-02").paused).toEqual([
      { name: "Penny", until: "2026-12-08" },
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
      staleNoWeek: false,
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
