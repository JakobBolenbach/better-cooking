// Pruning the rows of earlier places never changes the plan (#689): the plan's input (candidates, hand prices, failed searches) is the same before and after.
import { describe, expect, it } from "vitest";
import { planInput, type FetchedNotes } from "../src/shopPlanItems";
import { formatCatalog } from "../src/priceCatalogWrite";
import { pruneFarText } from "../src/stopsWrite";

const LIST = "# List\n\n- [ ] 1 l Milch\n";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const IN = "50.95000, 6.96000";
const FAR = "53.55000, 10.00000";
const front = (ids: string[]) =>
  `---\nplace: Somewhere\nplace-coordinates: [50.94, 6.96]\nradius: 15\nstops-search:\n${ids.map((i) => `  - "${i}"`).join("\n")}\n---\n`;
const row = (chain: string, id: string, at: string, use: string) =>
  `| ${chain} | ${chain} ${id} | | ${at} | ${id} | ${use} |`;
const note = (rows: string[], extra = "", ids = ["penny|2222", "penny|3333", "kaufland|DE1234"]) =>
  `${front(ids)}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n${extra}`;
const PRICES = "\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Penny | Milch | 1,19 |\n";
const notes = (searches: FetchedNotes["searches"] = {}): FetchedNotes => ({
  catalogs: {},
  today: "2026-12-21",
  searches,
});

/** The plan input of the note before and after the pruning, and what went. */
function both(text: string, searches?: FetchedNotes["searches"]) {
  const after = pruneFarText(text, "en");
  return {
    before: planInput(LIST, text, notes(searches)),
    after: planInput(LIST, after.text, notes(searches)),
    gone: after.gone,
  };
}

describe("pruning leaves the plan's input as it was", () => {
  it("a far auto row of a chain that has a store in the radius", () => {
    const r = both(note([row("Penny", "1111", IN, "auto"), row("Penny", "2222", FAR, "auto")]));
    expect(r.gone).toHaveLength(1);
    expect(r.after).toEqual(r.before);
  });
  it("a far auto row of a chain with nothing else, search none or failed or unknown", () => {
    for (const s of [{}, { penny: "none" as const }, { penny: "failed" as const }]) {
      const r = both(note([row("Kaufland", "DE1234", FAR, "auto")]), s);
      expect(r.gone).toHaveLength(1);
      expect(r.after).toEqual(r.before);
    }
  });
  it("a chain-level price row does not make the chain a candidate once its far rows are gone (the rows stay)", () => {
    for (const s of [{}, { penny: "none" as const }, { penny: "failed" as const }]) {
      const r = both(note([row("Penny", "2222", FAR, "auto")], PRICES), s);
      expect(r.gone).toEqual([]);
      expect(r.after).toEqual(r.before);
    }
  });
  it("a chain-level product choice or pin keeps the far rows too", () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny | Bio Milch | no |\n";
    const pin =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny | | buy here |\n";
    for (const extra of [choices, pin]) {
      const r = both(note([row("Penny", "2222", FAR, "auto")], extra), { penny: "failed" });
      expect(r.gone).toEqual([]);
      expect(r.after).toEqual(r.before);
    }
  });
  it("a chain with a no row inside the radius and old far rows is not switched off by pruning, also when its search failed", () => {
    const rows = [row("Penny", "1111", IN, "no"), row("Penny", "2222", FAR, "auto"), row("Penny", "3333", FAR, "auto")];
    for (const s of [{}, { penny: "failed" as const }, { penny: "none" as const }]) {
      const r = both(note(rows), s);
      expect(r.gone).toEqual([]);
      expect(r.after).toEqual(r.before);
    }
  });
  it("with a yes or auto row left, the far rows go and the plan is the same", () => {
    const rows = [row("Penny", "1111", IN, "no"), row("Penny", "4444", IN, "auto"), row("Penny", "2222", FAR, "auto")];
    const r = both(note(rows), { penny: "failed" });
    expect(r.gone).toHaveLength(1);
    expect(r.after).toEqual(r.before);
  });
  it("a market named by a fetched note whose row is gone is shown by the chain, never by its id", () => {
    const rows = [row("Penny", "100001", IN, "auto"), row("Penny", "100002", FAR, "auto")];
    const text = note(rows, "", ["penny|100002"]);
    const catalog = formatCatalog(
      {
        header: {
          chain: "penny",
          format: "chain",
          fetched: "2026-12-20T10:00",
          market: "100002",
          week: { from: "2026-12-14", until: "2026-12-20" },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [],
      },
      "Penny",
      "en",
    );
    const n: FetchedNotes = { catalogs: { penny: catalog }, today: "2026-12-21" };
    const mark = (t: string) => planInput(LIST, t, n).stores.find((s) => s.chain === "penny")?.priceMarket;
    expect(mark(text)).toBe("Penny 100002");
    expect(mark(pruneFarText(text, "en").text)).toBe("Penny");
  });
});
