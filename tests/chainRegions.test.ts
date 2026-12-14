// The offer region of a chain's markets (#327, review of the first round): the chain's note keeps one entry per market id, "Find stores" and the migration
// fill it, a run keeps it, and the representative market reads it. Self-written notes.
import { describe, expect, it } from "vitest";
import { lidlRegionUnknown, mergeRegions, regionOfMarket, regionOfStop, withRegion } from "../src/chainRegions";
import { chainTargets } from "../src/chainUse";
import { chainOf } from "../src/chains";
import { planNotes } from "../src/migrateNotes";
import { migrateStoresText } from "../src/migrateStores";
import { parseCatalog, type CatalogHeader, type PriceCatalog } from "../src/priceCatalog";
import { MAX_REGIONS } from "../src/priceCatalogHeader";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { Stop } from "../src/stops";

const head = (over: Partial<CatalogHeader> = {}): CatalogHeader => ({
  chain: "lidl",
  format: "chain",
  sources: [],
  misses: [],
  ...over,
});
const text = (h: CatalogHeader): string => formatCatalog({ header: h, offers: [], regular: [] }, "Lidl", "en");
const back = (t: string): PriceCatalog => {
  const p = parseCatalog(t);
  if (!p.ok) throw new Error(p.problem);
  return p.catalog;
};

describe("the regions line of a chain note", () => {
  it("reads back what it wrote, with and without a next region", () => {
    const h = head({
      regions: [
        { id: "DE90001", region: "901" },
        { id: "DE90002", region: "902", nextRegion: "903" },
      ],
    });
    expect(back(text(h)).header.regions).toEqual(h.regions);
  });
  it("a hostile entry makes the note unreadable instead of being taken, and the writer leaves it out", () => {
    const bad = text(head({ regions: [{ id: "DE90001", region: "901" }] })).replace("DE90001 901", "DE90001 9 0 1 x");
    expect(parseCatalog(bad).ok).toBe(false);
    const written = text(
      head({
        regions: [
          { id: "x y", region: "901" },
          { id: "DE90001", region: "[[x]]" },
        ],
      }),
    );
    expect(written).not.toContain("regions:");
  });
  it("keeps at most MAX_REGIONS, the newest", () => {
    let list = withRegion(undefined, { id: "A0", region: "1" });
    for (let i = 1; i <= MAX_REGIONS + 5; i++) list = withRegion(list, { id: `A${i}`, region: "1" });
    expect(list).toHaveLength(MAX_REGIONS);
    expect(list.at(-1)?.id).toBe(`A${MAX_REGIONS + 5}`);
    expect(list.some((r) => r.id === "A0")).toBe(false);
  });
  it("the later entry wins per market id", () => {
    expect(mergeRegions([{ id: "A", region: "1" }], [{ id: "A", region: "2", nextRegion: "3" }])).toEqual([
      { id: "A", region: "2", nextRegion: "3" },
    ]);
  });
  it("the region of a market comes from the list, else from the market the note was fetched for", () => {
    const h = head({ market: "DE90001", region: "901", regions: [{ id: "DE90002", region: "902" }] });
    expect(regionOfMarket(h, "DE90002")).toEqual({ id: "DE90002", region: "902" });
    expect(regionOfMarket(h, "DE90001")).toEqual({ id: "DE90001", region: "901" });
    expect(regionOfMarket(h, "DE90003")).toBeUndefined();
  });
});

describe("the representative market reads its region from the note", () => {
  const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
  const front = "---\nplace: x\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n";
  const stores = (...rows: string[]) => `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n`;
  const NEAR = "| Lidl | Lidl Nah | a | 50.95000, 6.96000 | DE90002 | yes |";
  const FAR = "| Lidl | Lidl Fern | b | 51.04000, 7.05000 | DE90001 | yes |";
  it("a stop that is not the market the note was fetched for has its region too (no national flyer by silence)", () => {
    const h = head({ market: "DE90001", region: "901", regions: [{ id: "DE90002", region: "902" }] });
    const [t] = chainTargets(stores(NEAR, FAR), { lidl: h }, "2026-12-02");
    // the market of the note goes first (#628), the nearest stop follows; both carry their region
    expect(t.market).toMatchObject({ id: "DE90001", region: "901" });
    expect(t.candidates.map((m) => [m.id, m.region])).toEqual([
      ["DE90001", "901"],
      ["DE90002", "902"],
    ]);
  });
  it("Penny: the region of a market found by 'Find stores' is the one the run asks with", () => {
    const row = "| Penny | Penny Nah | a | 50.95000, 6.96000 | 100001 | yes |";
    const h = head({ chain: "penny", regions: [{ id: "100001", region: "12A-03-45", nextRegion: "12A-03-46" }] });
    const [t] = chainTargets(stores(row), { penny: h }, "2026-12-02");
    expect(t.market).toMatchObject({ region: "12A-03-45", nextRegion: "12A-03-46" });
  });
});

describe("the migration keeps the regions", () => {
  it("a section's region goes to the plan with its market id; one without a valid id or token goes nowhere", () => {
    const t =
      "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · x\n- Region: 901\n- Next region: 902\n\n## Lidl B\n- Chain: lidl\n- Region: 903\n\n## Lidl C\n- Chain: lidl\n- Market: DE90003 · y\n- Region: 9 0\n";
    const m = migrateStoresText(t, "en");
    expect(m.regions).toEqual([{ chainId: "lidl", id: "DE90001", region: "901", nextRegion: "902" }]);
  });
  it("a section whose market is a row already keeps its name as a row without id (tests 8, 15)", () => {
    const t =
      "# Stores\n\n## Penny Alt\n- Chain: penny\n- Market: 100001 · x\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Neu | y | | 100001 | yes |\n";
    const m = migrateStoresText(t, "en");
    expect(m.kept).toEqual(["Penny Alt"]);
    expect(m.aliased).toEqual(["Penny Alt"]);
    expect(m.added.map((s) => [s.name, s.id, s.use])).toEqual([["Penny Alt", undefined, "auto"]]);
    // a section named like a row of the table needs no second row
    const same = migrateStoresText(t.replace("## Penny Alt", "## Penny Neu"), "en");
    expect(same.added).toEqual([]);
    expect(same.aliased).toEqual([]);
  });
  const old = (market: string, region: string, fetched: string, extra: Partial<CatalogHeader> = {}) => ({
    path: `Preise/Lidl ${market}.md`,
    text: formatCatalog(
      { header: head({ format: undefined, market, region, fetched, ...extra }), offers: [], regular: [] },
      `Lidl ${market}`,
      "en",
    ),
  });
  const lidl = chainOf("lidl")!;
  const plan = (notes: ReturnType<typeof old>[], sections: Parameters<typeof planNotes>[5] = []) =>
    planNotes(notes, {}, (c) => `Preise/${c.name}.md`, chainOf, "2026-12-08", sections);
  it("the notes of two Lidl stores give the regions of both markets, the sections' regions come first and lose to a note", () => {
    const m = plan(
      [old("DE90001", "901", "2026-12-01T10:00"), old("DE90002", "902", "2026-12-07T10:00")],
      [
        { chainId: "lidl", id: "DE90003", region: "903" },
        { chainId: "lidl", id: "DE90001", region: "999" },
      ],
    ).merges[0];
    expect(m.catalog.header.regions).toEqual([
      { id: "DE90003", region: "903" },
      { id: "DE90001", region: "901" },
      { id: "DE90002", region: "902" },
    ]);
  });
  it("a chain with sections that name regions but no old note gets its note written with the regions only", () => {
    const m = plan([], [{ chainId: "lidl", id: "DE90003", region: "903" }]).merges;
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ chain: lidl, regionsOnly: true, sources: [], trash: [] });
    expect(m[0].catalog.header).toMatchObject({
      chain: "lidl",
      format: "chain",
      regions: [{ id: "DE90003", region: "903" }],
    });
  });
  it("a foreign note at the chain's path, with no old note and only a section region, blocks the chain by name", () => {
    const m = planNotes([], { lidl: "# My own note\n" }, (c) => `Preise/${c.name}.md`, chainOf, "2026-12-08", [
      { chainId: "lidl", id: "DE90003", region: "903" },
    ]);
    expect(m.merges).toEqual([]);
    expect(m.blocked).toEqual([{ chain: lidl, path: "Preise/Lidl.md", why: "foreign" }]);
  });
  it("a damaged chain note, with no old note and only a section region, blocks the chain as unreadable and is not rewritten", () => {
    const damaged = text(head({ regions: [{ id: "DE90001", region: "901" }] })).replace("regular: 0", "regular: 9");
    expect(parseCatalog(damaged).ok).toBe(false);
    const m = planNotes([], { lidl: damaged }, (c) => `Preise/${c.name}.md`, chainOf, "2026-12-08", [
      { chainId: "lidl", id: "DE90003", region: "903" },
    ]);
    expect(m.merges).toEqual([]);
    expect(m.blocked).toEqual([{ chain: lidl, path: "Preise/Lidl.md", why: "unreadable" }]);
  });
  it("regions the chain's note holds already need no merge", () => {
    const note = text(head({ regions: [{ id: "DE90003", region: "903" }] }));
    const m = planNotes([], { lidl: note }, (c) => `Preise/${c.name}.md`, chainOf, "2026-12-08", [
      { chainId: "lidl", id: "DE90003", region: "903" },
    ]);
    expect(m.merges).toEqual([]);
  });
  it("a note of the beta whose last attempt was 'unlisted' becomes an unlisted entry for its market (D14)", () => {
    const p = chainOf("penny")!;
    const notes = [
      {
        path: "Preise/Penny Alt.md",
        text: formatCatalog(
          {
            header: {
              chain: "penny",
              market: "100001",
              attempt: { day: "2026-12-05", result: "unlisted" },
              sources: [],
              misses: [],
            },
            offers: [],
            regular: [],
          },
          "Penny Alt",
          "en",
        ),
      },
    ];
    const merged = planNotes(notes, {}, (c) => `Preise/${c.name}.md`, chainOf, "2026-12-08").merges[0];
    expect(merged.chain).toBe(p);
    expect(merged.catalog.header.unlisted).toEqual([{ id: "100001", day: "2026-12-05" }]);
  });
});

describe("a Lidl run whose market has no known offer region (#402)", () => {
  const TABLE =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
  const unknown = (row: string, header?: CatalogHeader): boolean =>
    lidlRegionUnknown(chainTargets(`${TABLE}${row}\n`, { lidl: header }, "2026-12-08").find((t) => t.id === "lidl"));
  const lidl = (id: string, use = "yes") => `| Lidl | Lidl Muster | Weg 1 | 50.96, 6.90 | ${id} | ${use} |`;
  it("is unknown for a Lidl id that no note gives a region", () => {
    expect(unknown(lidl("DE90001"))).toBe(true);
    expect(unknown(lidl("DE90001"), head({ regions: [{ id: "DE90002", region: "901" }] }))).toBe(true);
    expect(unknown(lidl("DE90001"), head({ regions: [{ id: "DE90001", region: "n/a" }] }))).toBe(true);
  });
  it("is known by the note's list or by the market the note was fetched for", () => {
    expect(unknown(lidl("DE90001"), head({ regions: [{ id: "DE90001", region: "901" }] }))).toBe(false);
    expect(unknown(lidl("DE90001"), head({ market: "DE90001", region: "902" }))).toBe(false);
  });
  it("a store list's national region 0 is a region that is known", () => {
    expect(unknown(lidl("DE90001"), head({ regions: [{ id: "DE90001", region: "0" }] }))).toBe(false);
  });
  it("a region a store search found counts with no note at all: the first run of a new user reads the regional flyer, no second download follows (#402)", () => {
    const text = `${TABLE}${lidl("DE90001")}\n`;
    const found = { lidl: [{ id: "DE90001", region: "901", nextRegion: "902" }] };
    const target = chainTargets(text, {}, "2026-12-08", false, {}, found).find((t) => t.id === "lidl");
    expect(target?.market).toMatchObject({ id: "DE90001", region: "901", nextRegion: "902" });
    expect(lidlRegionUnknown(target)).toBe(false);
    // the note's own entry wins over the search's
    const own = head({ regions: [{ id: "DE90001", region: "903" }] });
    const noted = chainTargets(text, { lidl: own }, "2026-12-08", false, {}, found).find((t) => t.id === "lidl");
    expect(noted?.market?.region).toBe("903");
  });
  it("is known by a store section of the beta", () => {
    const stop: Stop = {
      chain: "Lidl",
      chainId: "lidl",
      name: "Lidl Muster",
      address: "",
      use: "yes",
      id: "DE90001",
      region: "903",
    };
    expect(regionOfStop(stop, undefined)).toEqual({ id: "DE90001", region: "903" });
  });
  it("is no question without a used Lidl stop that has Lidl's own market id", () => {
    expect(unknown(lidl("DE90001", "no"))).toBe(false);
    expect(unknown(lidl("osm:node/12"))).toBe(false);
    expect(unknown("| Penny | Penny | Weg 1 | 50.96, 6.90 | 1111 | yes |")).toBe(false);
    expect(lidlRegionUnknown(undefined)).toBe(false);
  });
});
