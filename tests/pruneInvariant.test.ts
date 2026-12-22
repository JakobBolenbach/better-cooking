// Pruning the rows of earlier places never changes which stores the plan uses (#689): the plan's input (candidates, hand prices, failed searches) and the chains a price fetch
// targets are the same before and after. The text that names a market may name the chain instead of a row that is gone; nothing else differs.
import { describe, expect, it } from "vitest";
import { chainTargets } from "../src/chainUse";
import { headersOf } from "../src/fetchMerge";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, type FetchedNotes } from "../src/shopPlanItems";
import { pruneFarText } from "../src/stopsWrite";
import type { SearchState } from "../src/searchState";

const LIST = "# List\n\n- [ ] 1 l Milch\n";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const IN = "50.95000, 6.96000";
const FAR = "53.55000, 10.00000";
const TODAY = "2026-12-21";
const front = (ids: string[], place = "Somewhere") =>
  `---\nplace: ${place}\nplace-coordinates: [50.94, 6.96]\nradius: 15\nstops-search:\n${ids.map((i) => `  - "${i}"`).join("\n")}\n---\n`;
const row = (chain: string, id: string, at: string, use: string) =>
  `| ${chain} | ${chain} ${id} | | ${at} | ${id} | ${use} |`;
const IDS = ["penny|100002", "penny|100003", "kaufland|DE1234", "osm:node/9", "aldi-nord|200001"];
const note = (rows: string[], extra = "", place?: string) =>
  `${front(IDS, place)}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n${extra}`;
const PRICES = (store: string) =>
  `\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| ${store} | Milch | 1,19 |\n`;
const fetched = (chain: "penny" | "kaufland", day = "2026-12-20", market?: string): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        fetched: `${day}T10:00`,
        ...(market ? { market } : {}),
        week: { from: "2026-12-14", until: "2026-12-20" },
        sources: [],
        misses: [],
      },
      offers: [],
      regular: [],
    },
    chain === "penny" ? "Penny" : "Kaufland",
    "en",
  );

interface Case {
  searches?: Record<string, SearchState | undefined>;
  catalogs?: Record<string, string | undefined>;
}
/** The plan input and the fetch targets of the note before and after the pruning, and what went. */
function both(text: string, c: Case = {}) {
  const gone = pruneFarText(text, "en");
  const notes: FetchedNotes = { catalogs: c.catalogs ?? {}, today: TODAY, searches: c.searches ?? {} };
  const look = (t: string) => ({
    plan: planInput(LIST, t, notes),
    targets: chainTargets(t, headersOf(notes.catalogs), TODAY, false, notes.searches).map((x) => ({
      id: x.id,
      status: x.status,
      stops: x.stops.length > 0,
      wide: x.wide,
      market: x.market?.id,
      reference: x.reference,
    })),
  });
  return { before: look(text), after: look(gone.text), gone: gone.gone };
}
const same = (text: string, c: Case = {}, goes = true) => {
  const r = both(text, c);
  expect(r.gone.length > 0).toBe(goes);
  expect(r.after).toEqual(r.before);
};

describe("pruning leaves the stores the plan uses as they were", () => {
  const states: (SearchState | undefined)[] = [undefined, "none", "failed"];
  it("a far auto row of a chain that has a store in the radius, with a fresh fetched note", () => {
    for (const s of states)
      same(note([row("Penny", "100001", IN, "auto"), row("Penny", "100002", FAR, "auto")]), {
        searches: { penny: s },
        catalogs: { penny: fetched("penny", "2026-12-20", "100001") },
      });
  });
  it("a far auto row of a chain with nothing else (Penny and Kaufland need a market), the search on the same chain, a fresh fetched note", () => {
    for (const s of states)
      for (const [chain, id, key] of [
        ["Penny", "100002", "penny"],
        ["Kaufland", "DE1234", "kaufland"],
      ] as const)
        same(note([row(chain, id, FAR, "auto")]), {
          searches: { [key]: s },
          catalogs: { [key]: fetched(key, "2026-12-20", id) },
        });
  });
  it("Aldi Süd, whose search failed or never ran (the chain-wide rule), and Aldi Nord with a Süd postcode in the place", () => {
    for (const s of states) {
      same(note([row("Aldi Süd", "osm:node/9", FAR, "auto")]), { searches: { "aldi-sued": s } });
      same(note([row("Aldi Nord", "200001", FAR, "auto")], "", "20095 Elsewhere"), { searches: { "aldi-nord": s } });
      same(note([row("Aldi Nord", "200001", FAR, "auto")], "", "80331 Elsewhere"), { searches: { "aldi-nord": s } });
    }
  });
  it("a chain-level price row, product choice or pin keeps the far rows, so the chain does not become a candidate", () => {
    const choice = (w: string) =>
      `\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny | ${w ? "" : "Bio Milch"} | ${w || "no"} |\n`;
    for (const s of states)
      for (const extra of [PRICES("Penny"), choice(""), choice("buy here")])
        same(note([row("Penny", "100002", FAR, "auto")], extra), { searches: { penny: s } }, false);
    for (const s of states)
      same(
        note([row("Aldi Süd", "osm:node/9", FAR, "auto")], PRICES("Aldi Süd")),
        { searches: { "aldi-sued": s } },
        false,
      );
  });
  it("a chain with a no row inside the radius and old far rows is not switched off, also when its search failed", () => {
    const rows = [
      row("Penny", "100001", IN, "no"),
      row("Penny", "100002", FAR, "auto"),
      row("Penny", "100003", FAR, "auto"),
    ];
    for (const s of states)
      same(
        note(rows),
        { searches: { penny: s }, catalogs: { penny: fetched("penny", "2026-12-20", "100001") } },
        false,
      );
  });
  it("with a row left that is not no, the far rows go", () => {
    const rows = [
      row("Penny", "100001", IN, "no"),
      row("Penny", "100004", IN, "auto"),
      row("Penny", "100002", FAR, "auto"),
    ];
    for (const s of states) same(note(rows), { searches: { penny: s } });
  });
  it("a store with hand prices only and a legacy store section are not touched, the rows beside them go", () => {
    const legacy = "\n## Corner shop\n- Distance: 1 km\n\n## Penny Alt\n- Chain: penny\n";
    for (const s of states)
      same(note([row("Penny", "100002", FAR, "auto")], legacy + PRICES("Corner shop")), { searches: { penny: s } });
    // the legacy section keeps the chain with a row, so even a chain-level price row lets the far row go
    same(note([row("Penny", "100002", FAR, "auto")], "\n## Penny Alt\n- Chain: penny\n" + PRICES("Penny")), {
      searches: { penny: "failed" },
    });
  });
  it("the order of the candidates stays the note's when a chain loses its last far rows", () => {
    for (const [first, second] of [
      [row("Kaufland", "DE1234", FAR, "auto"), row("Penny", "100001", IN, "auto")],
      [row("Penny", "100001", IN, "auto"), row("Kaufland", "DE1234", FAR, "auto")],
    ])
      same(note([first, second]), {
        searches: { kaufland: "failed" },
        catalogs: { kaufland: fetched("kaufland", "2026-12-20", "DE1234") },
      });
  });
  it("a market named by a fetched note whose row is gone is shown by the chain, never by its id", () => {
    const text = note([row("Penny", "100001", IN, "auto"), row("Penny", "100002", FAR, "auto")]);
    const n: FetchedNotes = { catalogs: { penny: fetched("penny", "2026-12-20", "100002") }, today: TODAY };
    const mark = (t: string) => planInput(LIST, t, n).stores.find((s) => s.chain === "penny")?.priceMarket;
    expect(mark(text)).toBe("Penny 100002");
    expect(mark(pruneFarText(text, "en").text)).toBe("another Penny branch");
  });
});
