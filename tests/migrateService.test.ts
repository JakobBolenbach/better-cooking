// The migration to prices per chain through the real services over a fake vault (#327, ADR 0012 D15): the thirteen tests the ADR names, a damaged
// note and hostile notes. Self-written notes.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import type { TFile } from "obsidian";
import { chainOf } from "../src/chains";
import { chainsWithOldNotes, noteKind } from "../src/chainNotes";
import { PriceFetcher } from "../src/fetchPricesService";
import { Migration } from "../src/migrateService";
import { migrateSections } from "../src/migrateView";
import { parseCatalog, type OfferRow, type PriceCatalog, type RegularRow } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput } from "../src/shopPlanItems";
import { mergeStops } from "../src/stopsMerge";
import { readStops } from "../src/stops";
import { summarizeRun } from "../src/fetchStatus";
import { fakeVault } from "./vaultFake";

const TODAY = new Date(2026, 11, 8, 9, 30);
const WEEK = { from: "2026-12-07", until: "2026-12-13" };
const LAST = { from: "2026-11-30", until: "2026-12-06" };

const reg = (id: string, price: number, seen: string, over: Partial<RegularRow> = {}): RegularRow => ({
  product: `Produkt ${id}`,
  brand: "",
  price,
  amount: "1 kg",
  unitPrice: "",
  seen,
  kind: "regular",
  id,
  page: `/p/${id}`,
  ...over,
});
const offer = (id: string, week = WEEK): OfferRow => ({
  product: `Angebot ${id}`,
  brand: "",
  price: 1.5,
  amount: "500 g",
  unitPrice: "",
  from: week.from,
  until: week.until,
  id,
});
const cat = (
  chain: string,
  header: Partial<PriceCatalog["header"]>,
  offers: OfferRow[] = [],
  regular: RegularRow[] = [],
): PriceCatalog => ({
  header: { chain, sources: [], misses: [], ...header },
  offers,
  regular,
});
/** A note per store of the beta: the marker and no format line. */
const beta = (c: PriceCatalog, name: string, lang: "en" | "de" = "en") => formatCatalog(c, name, lang);
const chainNote = (c: PriceCatalog, name: string, lang: "en" | "de" = "en") =>
  formatCatalog({ ...c, header: { ...c.header, format: "chain" } }, name, lang);

const STORES = `# Stores

## Penny Köln
- Chain: penny
- Market: 100001 · Penny, Weg 1, 50667 Köln
- Region: 12A-03-45
- Prices: [[Prices/Penny Köln]]

## Penny Süd
- Chain: penny
- Market: 100002 · Penny, Weg 2, 50968 Köln
- Region: 12A-03-45
- Tip: card
- Prices: [[Prices/Penny Süd]]

## Aldi Nord
- Chain: aldi-nord
- Prices: [[Prices/Aldi Nord]]

## Corner shop
- Place: Köln

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Penny Köln | Milch |  | 1.09 | 1 l |  |  | 2026-11-20 | manual |
| Penny Süd | Milch |  | 0.99 | 1 l |  |  | 2026-11-21 | manual |
| Corner shop | Milch |  | 1.20 | 1 l |  |  | 2026-11-20 | manual |

## Product choices

| Item | Store | Product | Choice |
| --- | --- | --- | --- |
| Milch | Penny Köln | Vollmilch | yes |
| Milch | Penny Süd | Vollmilch | no |
`;

function setup(
  files: Record<string, string>,
  lang: "en" | "de" = "en",
  o: { trashFails?: string[]; processFails?: string } = {},
) {
  const v = fakeVault({ "Stores.md": STORES, ...files });
  const trashed: string[] = [];
  const base = v.vault.process;
  v.vault.process = async (f: TFile, change: (t: string) => string) => {
    if (o.processFails && f.path === o.processFails) throw new Error("disk full");
    return base(f, change);
  };
  const app = {
    vault: v.vault,
    fileManager: {
      trashFile: async (f: TFile) => {
        if (o.trashFails?.includes(f.path)) throw new Error("read only");
        trashed.push(f.path);
        v.texts.delete(f.path);
        v.files.delete(f.path);
      },
    },
  };
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: app as never, noteLang: () => lang, lists });
  const migration = new Migration({ app: app as never, noteLang: () => lang, lists, catalogs, now: () => TODAY });
  return { ...v, trashed, app, lists, catalogs, migration, asked: [] as string[] };
}
type Env = ReturnType<typeof setup>;
const read = (r: Env, path: string): PriceCatalog => {
  const p = parseCatalog(r.texts.get(path) ?? "");
  if (!p.ok) throw new Error(`${path}: ${p.ok ? "" : p.problem}`);
  return p.catalog;
};
const folderFiles = (r: Env): string[] => [...r.texts.keys()].filter((k) => /^(Prices|Preise)\//.test(k)).sort();

describe("the plan", () => {
  it("lists what changes and does not change anything", async () => {
    const r = setup({
      "Prices/Penny Köln.md": beta(cat("penny", { market: "100001" }, [], [reg("a", 1, "2026-12-01")]), "Penny Köln"),
    });
    const before = new Map(r.texts);
    const plan = await r.migration.plan();
    expect(plan.empty).toBe(false);
    expect(plan.stores.added.map((s) => [s.name, s.chain, s.id ?? "", s.use])).toEqual([
      ["Penny Köln", "Penny", "100001", "yes"],
      ["Penny Süd", "Penny", "100002", "yes"],
      ["Aldi Nord", "Aldi Nord", "", "auto"],
    ]);
    expect(plan.notes.merges.map((m) => [m.chain.id, m.target, m.trash])).toEqual([
      ["penny", "Prices/Penny.md", ["Prices/Penny Köln.md"]],
    ]);
    expect(plan.readAsChain).toEqual({ prices: 3 - 1, choices: 2 });
    expect(plan.conflicts).toEqual([
      {
        item: "Milch",
        product: "Vollmilch",
        chain: "Penny",
        says: [
          { store: "Penny Köln", choice: "yes" },
          { store: "Penny Süd", choice: "no" },
        ],
      },
    ]);
    expect(r.texts).toEqual(before);
  });
});

describe("the Stores note", () => {
  it("turns a section with a chain into a stop row, takes out only the owned lines, keeps tips and the price book as they are (tests 8, 10)", async () => {
    const r = setup({});
    await r.migration.run();
    const text = r.texts.get("Stores.md") ?? "";
    expect(text).toContain("## Penny Süd\n- Tip: card\n");
    expect(text).not.toMatch(/- Chain:|- Market:|- Region:|- Prices:/);
    expect(text).not.toContain("## Penny Köln");
    expect(text).not.toContain("## Aldi Nord\n");
    expect(text).toContain("## Corner shop\n- Place: Köln");
    // the price book and the choices are not rewritten
    expect(text).toContain("| Penny Köln | Milch |  | 1.09 | 1 l |  |  | 2026-11-20 | manual |");
    expect(text).toContain("| Milch | Penny Süd | Vollmilch | no |");
    const stops = readStops(text);
    expect(stops.invalid).toEqual([]);
    expect(stops.rows.map((x) => [x.stop.name, x.stop.chainId, x.stop.id, x.stop.use])).toEqual([
      ["Penny Köln", "penny", "100001", "yes"],
      ["Penny Süd", "penny", "100002", "yes"],
      ["Aldi Nord", "aldi-nord", undefined, "auto"],
    ]);
    // the stops are "not on the route" (no coordinates), valid, and the names still read as the chain: prices and choices keep working; the national Aldi Nord row is `auto` without coordinates, so it is no candidate (D8)
    const input = planInput("# L\n\n- [ ] 1 l Milch\n", text);
    expect(input.stores.map((s) => s.name).sort()).toEqual(["Corner shop", "Penny"]);
    expect(input.prices.filter((p) => p.store === "penny").map((p) => p.price)).toEqual([1.09, 0.99]);
    expect(input.choices.map((c) => c.store)).toEqual(["Penny", "Penny"]);
  });
  it("keeps the old name in the Store column and the chain in the Chain column; the market label becomes the address", async () => {
    const r = setup({});
    await r.migration.run();
    const row = readStops(r.texts.get("Stores.md") ?? "").rows[0].stop;
    expect(row).toMatchObject({ name: "Penny Köln", chain: "Penny", address: "Penny, Weg 1, 50667 Köln" });
  });
  it("a section with a market and no chain stays as it is; a market that is a stop already is not added twice", async () => {
    const stores = `# Stores\n\n## Odd\n- Market: 5 · x\n\n## Penny Alt\n- Chain: penny\n- Market: 100001 · x\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Neu | y | 50.9, 6.9 | 100001 | auto |\n`;
    const r = setup({ "Stores.md": stores });
    await r.migration.run();
    const text = r.texts.get("Stores.md") ?? "";
    expect(text).toContain("## Odd\n- Market: 5 · x");
    expect(text).not.toContain("## Penny Alt");
    // the section's name stays as a row without market number: prices and choices that use it still read as the chain (test 8)
    expect(readStops(text).rows.map((x) => [x.stop.name, x.stop.id, x.stop.use])).toEqual([
      ["Penny Neu", "100001", "auto"],
      ["Penny Alt", undefined, "auto"],
    ]);
  });
  it("a Stores note that cannot be written is reported and the notes are still merged", async () => {
    const r = setup({ "Prices/Penny Köln.md": beta(cat("penny", { market: "100001" }), "Penny Köln") }, "en", {
      processFails: "Stores.md",
    });
    const done = await r.migration.run();
    expect(done.storesFailed).toBe(true);
    expect(r.texts.get("Stores.md")).toBe(STORES);
    expect(done.merged).toEqual(["Penny"]);
  });
});

describe("the notes", () => {
  it("test 1: a store called like its chain is rewritten in place, not trashed, no row lost", async () => {
    const c = cat(
      "aldi-nord",
      { fetched: "2026-12-08T08:00", week: WEEK, attempt: { day: "2026-12-08", result: "ok" }, baseline: 7 },
      [offer("o1")],
      [reg("a", 1.1, "2026-12-01"), reg("b", 2.2, "2026-12-02")],
    );
    const r = setup({ "Prices/Aldi Nord.md": beta(c, "Aldi Nord") });
    const done = await r.migration.run();
    expect(r.trashed).toEqual([]);
    // Penny has no old note here, but its sections name regions: those go into its note
    expect(done.merged).toEqual(["Aldi Nord", "Penny"]);
    const after = read(r, "Prices/Aldi Nord.md");
    expect(after.header).toMatchObject({ chain: "aldi-nord", format: "chain", baseline: 7 });
    expect(after.regular.map((x) => x.id).sort()).toEqual(["a", "b"]);
    expect(after.offers.map((x) => x.id)).toEqual(["o1"]);
    expect(after.header.migratedLeft).toBeUndefined();
  });
  it("test 2: two stores of one chain merge by the rules, with hostile cell contents", async () => {
    const hostile = "Evil | [[x]] ![[y]] `code` ${x}";
    const k = cat(
      "penny",
      {
        market: "100001",
        region: "12A-03-45",
        fetched: "2026-12-01T09:00",
        week: LAST,
        baseline: 5,
        misses: [
          { key: "milch", day: "2026-12-01" },
          { key: "salz", day: "2026-11-20" },
        ],
      },
      [offer("old", LAST)],
      [reg("a", 1.0, "2026-11-20"), reg("b", 2.0, "2026-12-05", { product: hostile }), reg("only-k", 3, "2026-12-01")],
    );
    const s = cat(
      "penny",
      {
        market: "100002",
        region: "12A-03-45",
        fetched: "2026-12-08T07:00",
        week: WEEK,
        baseline: 9,
        misses: [{ key: "milch", day: "2026-12-06" }],
      },
      [offer("new")],
      [reg("a", 1.2, "2026-12-03"), reg("b", 9.9, "2026-12-01"), reg("only-s", 4, "2026-12-02")],
    );
    const r = setup({ "Prices/Penny Köln.md": beta(k, "Penny Köln"), "Prices/Penny Süd.md": beta(s, "Penny Süd") });
    await r.migration.run();
    expect(folderFiles(r)).toEqual(["Prices/Penny.md"]);
    const m = read(r, "Prices/Penny.md");
    // regular rows by Id, the newest Seen wins; nothing of either note is lost
    expect(m.regular.map((x) => [x.id, x.price]).sort()).toEqual([
      ["a", 1.2],
      ["b", 2.0],
      ["only-k", 3],
      ["only-s", 4],
    ]);
    // offers from the note with the newest fetch, and what belongs to them
    expect(m.offers.map((x) => x.id)).toEqual(["new"]);
    expect(m.header).toMatchObject({
      market: "100002",
      fetched: "2026-12-08T07:00",
      baseline: 9,
      week: WEEK,
      format: "chain",
    });
    // misses: a union, the newest day per key
    expect([...m.header.misses].sort((a, b) => a.key.localeCompare(b.key))).toEqual([
      { key: "milch", day: "2026-12-06" },
      { key: "salz", day: "2026-11-20" },
    ]);
    // the hostile text is written defused: no live link, image, backtick, and the table structure holds
    const text = r.texts.get("Prices/Penny.md") ?? "";
    expect(text).not.toMatch(/(?<!\\)\[\[x\]\]|!\[\[y\]\]|(?<!\\)`code`/);
    expect(text.split("\n").filter((l) => /^## /.test(l))).toHaveLength(2);
    expect(m.regular.find((x) => x.id === "b")?.product).toContain("Evil");
    expect(r.trashed.sort()).toEqual(["Prices/Penny Köln.md", "Prices/Penny Süd.md"]);
  });
  it("hostile notes: a title with a link and a line start, huge cells and a chain line that is no slug are read as data and break nothing", async () => {
    const note = beta(
      cat(
        "penny",
        { market: "100001", fetched: "2026-12-01T09:00", week: LAST },
        [offer("o", LAST)],
        [reg("x", 1, "2026-12-01")],
      ),
      "x\n# Evil [[a]]",
    );
    const noChain = note.replace("chain: penny", "chain: ../../Secret");
    const r = setup({
      "Prices/Penny Köln.md": note,
      "Prices/Weird.md": noChain,
      "Prices/mine.md": "# my notes\n- cheap\n",
    });
    const plan = await r.migration.plan();
    expect(plan.notes.unassigned).toEqual(["Prices/Weird.md"]);
    await r.migration.run();
    expect(r.texts.get("Prices/mine.md")).toBe("# my notes\n- cheap\n");
    expect(r.texts.has("Prices/Weird.md")).toBe(true);
    expect(read(r, "Prices/Penny.md").regular).toHaveLength(1);
  });
  it("test 3: a failed write trashes nothing, and the old notes stay", async () => {
    const r = setup(
      {
        "Prices/Penny Köln.md": beta(cat("penny", { market: "100001" }, [], [reg("a", 1, "2026-12-01")]), "Penny Köln"),
      },
      "en",
      {
        processFails: "Prices/Penny.md",
      },
    );
    // the target does not exist yet: it is created, and a failing create is the failed write
    const create = r.vault.create;
    r.vault.create = async (p: string, t?: string) => {
      if (p === "Prices/Penny.md") throw new Error("disk full");
      return create(p, t);
    };
    const done = await r.migration.run();
    expect(done.failed).toEqual(["Penny"]);
    expect(r.trashed).toEqual([]);
    expect(r.texts.has("Prices/Penny Köln.md")).toBe(true);
    expect(r.texts.has("Prices/Penny.md")).toBe(false);
  });
  it("a write that does not read back trashes nothing", async () => {
    const r = setup({
      "Prices/Penny Köln.md": beta(cat("penny", { market: "100001" }, [], [reg("a", 1, "2026-12-01")]), "Penny Köln"),
    });
    const read = r.vault.read;
    r.vault.read = async (f: TFile) => (f.path === "Prices/Penny.md" ? "garbage" : read(f));
    const done = await r.migration.run();
    expect(done.failed).toEqual(["Penny"]);
    expect(r.trashed).toEqual([]);
  });
  it("test 5: a note without the marker at the target path (a hand-made Preise/Kaufland.md) is untouched; the chain's merge waits and the fetch says why", async () => {
    const mine = "# Kaufland\n\nmy shopping tips\n";
    const stores = STORES + "\n## Kaufland Süd\n- Chain: kaufland\n- Market: DE1234 · x\n";
    const r = setup({
      "Stores.md": stores,
      "Prices/Kaufland.md": mine,
      "Prices/Kaufland Süd.md": beta(
        cat("kaufland", { market: "DE1234" }, [], [reg("k", 1, "2026-12-01")]),
        "Kaufland Süd",
      ),
    });
    const plan = await r.migration.plan();
    expect(plan.notes.blocked).toEqual([expect.objectContaining({ path: "Prices/Kaufland.md", why: "foreign" })]);
    await r.migration.run();
    expect(r.texts.get("Prices/Kaufland.md")).toBe(mine);
    expect(r.texts.has("Prices/Kaufland Süd.md")).toBe(true);
    expect(r.trashed).not.toContain("Prices/Kaufland Süd.md");
    const f = fetcher(r, stores);
    await f.run();
    const line = summarizeRun(f.state().entries!, "en");
    expect(line).toContain(
      "Kaufland: Prices/Kaufland.md is not a Better Cooking note and stays as it is; please rename or move it.",
    );
    expect(summarizeRun(f.state().entries!, "de")).toContain(
      "Preise/Kaufland.md gehört nicht dem Plugin und bleibt unverändert; bitte umbenennen oder verschieben.",
    );
  });
  it("test 6: running it twice changes nothing the second time", async () => {
    const r = setup({
      "Prices/Penny Köln.md": beta(
        cat(
          "penny",
          { market: "100001", fetched: "2026-12-08T08:00", week: WEEK },
          [offer("o")],
          [reg("a", 1, "2026-12-01")],
        ),
        "Penny Köln",
      ),
      "Prices/Aldi Nord.md": beta(
        cat("aldi-nord", { fetched: "2026-12-08T08:00", week: WEEK }, [offer("o2")]),
        "Aldi Nord",
      ),
    });
    await r.migration.run();
    const after = new Map(r.texts);
    const trashed = [...r.trashed];
    const second = await r.migration.run();
    expect(second).toMatchObject({ stops: 0, merged: [], trashed: [], left: [], failed: [] });
    expect(r.texts).toEqual(after);
    expect(r.trashed).toEqual(trashed);
    expect((await r.migration.plan()).empty).toBe(true);
  });
  it("test 7: a migrated note at the target path (marker and format: chain) is read as new, an old one at the same path as old; in a German note too", async () => {
    for (const lang of ["en", "de"] as const) {
      const folder = lang === "de" ? "Preise" : "Prices";
      const c = cat("aldi-nord", { fetched: "2026-12-08T08:00", week: WEEK }, [offer("o")]);
      const mig = setup({ [`${folder}/Aldi Nord.md`]: chainNote(c, "Aldi Nord", lang) }, lang);
      expect(await mig.catalogs.readOld()).toEqual([]);
      expect(noteKind(mig.texts.get(`${folder}/Aldi Nord.md`))).toBe("chain");
      const old = setup({ [`${folder}/Aldi Nord.md`]: beta(c, "Aldi Nord", lang) }, lang);
      expect((await old.catalogs.readOld()).map((o) => o.path)).toEqual([`${folder}/Aldi Nord.md`]);
      // the old one blocks the fetch (nothing written, nothing asked), the new one does not
      const f = fetcher(
        old,
        "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n",
      );
      await f.run();
      expect(f.state().entries?.[0]).toMatchObject({ skipped: "migrate" });
      expect(old.texts.get(`${folder}/Aldi Nord.md`)).toBe(beta(c, "Aldi Nord", lang));
      expect(summarizeRun(f.state().entries!, "de")).toContain("Bitte erst auf Preise je Kette umstellen");
      expect(summarizeRun(f.state().entries!, "en")).toContain("please switch to prices per chain first");
      expect(old.asked).toEqual([]);
    }
  });
  it("test 4: a fetch before the migration writes nothing and says why (a note per store of the beta waits)", async () => {
    const r = setup({ "Prices/Penny Köln.md": beta(cat("penny", { market: "100001" }), "Penny Köln") });
    const f = fetcher(r);
    await f.run();
    expect(r.asked.some((u) => u.includes("penny"))).toBe(false);
    expect(f.state().entries?.find((e) => e.name === "Penny")).toMatchObject({ skipped: "migrate" });
    expect(folderFiles(r).filter((p) => p.includes("Penny"))).toEqual(["Prices/Penny Köln.md"]);
    // a chain with no old note is fetched normally (Aldi Nord has none here)
    expect(f.state().entries?.find((e) => e.name === "Aldi Nord")?.skipped).toBeUndefined();
  });
  it("test 9: a damaged old note is rescued, goes to the trash only after the target is written, and no longer blocks the chain", async () => {
    const good = beta(
      cat(
        "penny",
        { market: "100001", fetched: "2026-12-01T09:00", week: LAST },
        [offer("o", LAST)],
        [reg("g", 1, "2026-12-01")],
      ),
      "Penny Köln",
    );
    const damaged = beta(
      cat("penny", { market: "100002" }, [], [reg("d1", 1, "2026-12-02"), reg("d2", 2, "2026-12-03")]),
      "Penny Süd",
    ).replace("regular: 2", "regular: 9");
    const r = setup({ "Prices/Penny Köln.md": good, "Prices/Penny Süd.md": damaged });
    const order: string[] = [];
    const trash = r.app.fileManager.trashFile;
    r.app.fileManager.trashFile = async (f: TFile) => {
      order.push(`trash ${f.path} after write: ${r.texts.has("Prices/Penny.md")}`);
      return trash(f);
    };
    const plan = await r.migration.plan();
    expect(plan.notes.merges[0].sources.find((s) => s.state === "damaged")).toMatchObject({
      path: "Prices/Penny Süd.md",
      rescued: 2,
      problem: "counts",
    });
    await r.migration.run();
    expect(order).toEqual([
      "trash Prices/Penny Köln.md after write: true",
      "trash Prices/Penny Süd.md after write: true",
    ]);
    expect(
      read(r, "Prices/Penny.md")
        .regular.map((x) => x.id)
        .sort(),
    ).toEqual(["d1", "d2", "g"]);
    const now = await r.catalogs.readOld();
    expect(chainsWithOldNotes(now, await r.catalogs.readTexts()).size).toBe(0);
  });
  it("a note that could not be trashed is listed in the chain's header and never blocks the chain; a second run tries again", async () => {
    const r = setup(
      {
        "Prices/Penny Köln.md": beta(
          cat("penny", { market: "100001", fetched: "2026-12-08T08:00", week: WEEK }, [offer("o")]),
          "Penny Köln",
        ),
        "Prices/Penny Süd.md": beta(cat("penny", { market: "100002" }), "Penny Süd"),
      },
      "en",
      { trashFails: ["Prices/Penny Süd.md"] },
    );
    const done = await r.migration.run();
    expect(done.trashed).toEqual(["Prices/Penny Köln.md"]);
    expect(done.left).toEqual(["Prices/Penny Süd.md"]);
    expect(read(r, "Prices/Penny.md").header.migratedLeft).toEqual(["Prices/Penny Süd.md"]);
    const old = await r.catalogs.readOld();
    expect(old.map((o) => o.path)).toEqual(["Prices/Penny Süd.md"]);
    expect(chainsWithOldNotes(old, await r.catalogs.readTexts()).size).toBe(0);
    const f = fetcher(r);
    await f.run();
    expect(f.state().entries?.find((e) => e.name === "Penny")?.skipped).not.toBe("migrate");
    // the note is trashed once the trouble is gone, and the entry leaves the header
    const again = new Migration({
      app: r.app as never,
      noteLang: () => "en",
      lists: r.lists,
      catalogs: r.catalogs,
      now: () => TODAY,
    });
    r.app.fileManager.trashFile = async (file: TFile) =>
      void (r.trashed.push(file.path), r.texts.delete(file.path), r.files.delete(file.path));
    await again.run();
    expect(r.texts.has("Prices/Penny Süd.md")).toBe(false);
    expect(read(r, "Prices/Penny.md").header.migratedLeft).toBeUndefined();
  });
  it("test 13: merging keeps the more recent attempt, a running 7-day pause, the baseline of the note whose offers were taken, and both unlisted lists", async () => {
    const a = cat(
      "penny",
      {
        market: "100001",
        fetched: "2026-12-08T08:00",
        week: WEEK,
        baseline: 11,
        attempt: { day: "2026-12-08", result: "ok" },
        unlisted: [
          { id: "555555", day: "2026-12-03" },
          { id: "444444", day: "2026-12-01" },
        ],
      },
      [offer("n")],
    );
    const b = cat(
      "penny",
      {
        market: "100002",
        fetched: "2026-12-01T08:00",
        week: LAST,
        baseline: 4,
        attempt: { day: "2026-12-05", result: "blocked" },
        unlisted: [{ id: "555555", day: "2026-12-06" }],
      },
      [offer("o", LAST)],
    );
    const r = setup({ "Prices/Penny Köln.md": beta(a, "Penny Köln"), "Prices/Penny Süd.md": beta(b, "Penny Süd") });
    await r.migration.run();
    const m = read(r, "Prices/Penny.md").header;
    // a refusal of 5.12. is still running on 8.12. (until 12.12.): it is kept although another note's attempt is more recent
    expect(m.attempt).toEqual({ day: "2026-12-05", result: "blocked" });
    expect(m.baseline).toBe(11);
    expect(m.unlisted).toEqual([
      { id: "444444", day: "2026-12-01" },
      { id: "555555", day: "2026-12-06" },
    ]);
    // without a running pause the most recent attempt is kept
    const c = cat("penny", { market: "100002", attempt: { day: "2026-11-20", result: "blocked" } });
    const r2 = setup({ "Prices/Penny Köln.md": beta(a, "Penny Köln"), "Prices/Penny Süd.md": beta(c, "Penny Süd") });
    await r2.migration.run();
    expect(read(r2, "Prices/Penny.md").header.attempt).toEqual({ day: "2026-12-08", result: "ok" });
  });
  it("the chain note of the new kind that is there already goes into the merge and is not trashed", async () => {
    const existing = chainNote(
      cat(
        "penny",
        { market: "100001", fetched: "2026-12-08T08:00", week: WEEK },
        [offer("n")],
        [reg("e", 1, "2026-12-07")],
      ),
      "Penny",
    );
    const r = setup({
      "Prices/Penny.md": existing,
      "Prices/Penny Süd.md": beta(cat("penny", { market: "100002" }, [], [reg("s", 1, "2026-12-01")]), "Penny Süd"),
    });
    await r.migration.run();
    expect(
      read(r, "Prices/Penny.md")
        .regular.map((x) => x.id)
        .sort(),
    ).toEqual(["e", "s"]);
    expect(read(r, "Prices/Penny.md").offers.map((x) => x.id)).toEqual(["n"]);
    expect(r.trashed).toEqual(["Prices/Penny Süd.md"]);
  });
  it("an old note in the other language's folder is merged into the note language's chain note", async () => {
    const r = setup(
      {
        "Preise/Penny Köln.md": beta(
          cat("penny", { market: "100001" }, [], [reg("a", 1, "2026-12-01")]),
          "Penny Köln",
          "de",
        ),
      },
      "de",
    );
    await r.migration.run();
    expect(folderFiles(r)).toEqual(["Preise/Penny.md"]);
  });
});

describe("a radius search after the migration (tests 10 to 12)", () => {
  async function migrated() {
    const r = setup({});
    await r.migration.run();
    return readStops(r.texts.get("Stores.md") ?? "").rows;
  }
  it("test 10: a migrated row without coordinates stays assigned to its chain, is valid, and has Use yes with a valid id and auto without", async () => {
    const rows = await migrated();
    expect(rows.every((x) => x.stop.lat === undefined)).toBe(true);
    expect(rows.map((x) => [x.stop.chainId, x.stop.use, x.stop.id ?? ""])).toEqual([
      ["penny", "yes", "100001"],
      ["penny", "yes", "100002"],
      ["aldi-nord", "auto", ""],
    ]);
    expect(chainOf(rows[2].stop.chainId)?.name).toBe("Aldi Nord");
  });
  it("test 11: a search does not remove or change a migrated row, and removes an auto row it wrote itself that it no longer finds", async () => {
    const rows = await migrated();
    const own = {
      chain: "Penny",
      name: "Penny Neu",
      address: "z",
      lat: 50.9,
      lng: 6.9,
      id: "100777",
      use: "auto" as const,
      chainId: "penny",
    };
    const withOwn = [...rows, { stop: own, raw: "", nth: 0, index: 4 }];
    const result = mergeStops(withOwn, {
      found: [],
      radius: 15,
      searched: ["penny", "aldi-nord"],
      written: ["penny|100777"],
    });
    expect(result.removed.map((x) => x.stop.id)).toEqual(["100777"]);
    expect(result.rows.filter((x) => x.from && !result.removed.includes(x.from)).map((x) => x.stop.name)).toEqual([
      "Penny Köln",
      "Penny Süd",
      "Aldi Nord",
    ]);
  });
  it("test 12: a search that finds the id of a migrated row fills in its coordinates and address, keeps Use and the Store name and adds no second row", async () => {
    const rows = await migrated();
    const found = [
      { chain: "Penny", name: "Penny Köln Weg", address: "Weg 1, Köln", lat: 50.95, lng: 6.97, id: "100001" },
    ];
    const result = mergeStops(rows, {
      found,
      radius: 15,
      home: { lat: 50.94, lng: 6.96 },
      searched: ["penny"],
      written: [],
    });
    expect(result.rows.filter((x) => x.stop.id === "100001")).toHaveLength(1);
    const row = result.rows.find((x) => x.stop.id === "100001")!;
    expect(row.stop).toMatchObject({ name: "Penny Köln", use: "yes", lat: 50.95, lng: 6.97 });
    expect(row.stop.address).toBe("Penny, Weg 1, 50667 Köln");
    expect(result.counts.added).toBe(0);
  });
});

describe("what changes between the dialog and the run, and what only waits to be trashed", () => {
  const PENNY_A = () =>
    beta(
      cat(
        "penny",
        { market: "100001", fetched: "2026-12-08T08:00", week: WEEK },
        [offer("o")],
        [reg("a", 1, "2026-12-01")],
      ),
      "Penny Köln",
    );
  const PENNY_B = () => beta(cat("penny", { market: "100002" }, [], [reg("b", 2, "2026-12-02")]), "Penny Süd");
  it("a run that finds other texts than the dialog showed changes nothing and says so; with the digest of what it found it goes on", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A() });
    const plan = await r.migration.plan();
    r.texts.set("Prices/Penny Köln.md", PENNY_A().replace("regular: 1", "regular: 1\n"));
    const before = new Map(r.texts);
    const done = await r.migration.run(plan.basis);
    expect(done).toMatchObject({ changed: true, merged: [], trashed: [], stops: 0 });
    expect(r.texts).toEqual(before);
    const fresh = await r.migration.plan();
    expect((await r.migration.run(fresh.basis)).changed).toBe(false);
    expect(r.texts.has("Prices/Penny.md")).toBe(true);
  });
  it("an old note that grew between the plan and the write is not trashed unmerged: the chain is reported, nothing of it changes", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A(), "Prices/Penny Süd.md": PENNY_B() });
    const readOld = r.catalogs.readOld.bind(r.catalogs);
    // the second old note is changed by a sync right after the plan read the notes
    r.catalogs.readOld = async () => {
      const notes = await readOld();
      r.texts.set(
        "Prices/Penny Süd.md",
        beta(
          cat("penny", { market: "100002" }, [], [reg("b", 2, "2026-12-02"), reg("n", 3, "2026-12-09")]),
          "Penny Süd",
        ),
      );
      return notes;
    };
    const done = await r.migration.run();
    expect(done).toMatchObject({ failed: ["Penny"], changed: true, trashed: [] });
    expect(r.texts.has("Prices/Penny Süd.md")).toBe(true);
    expect(r.texts.has("Prices/Penny Köln.md")).toBe(true);
    expect(r.texts.has("Prices/Penny.md")).toBe(false);
  });
  /** The note at the chain's path appears while the merge is being written (another device): the first `create` finds it there. */
  const raced = (r: Env, text: string) => {
    const create = r.vault.create;
    r.vault.create = async (path: string, body?: string) => {
      if (path !== "Prices/Penny.md" || r.texts.has(path)) return create(path, body);
      await create(path, text);
      throw new Error("File already exists.");
    };
  };
  const ids = (r: Env) =>
    read(r, "Prices/Penny.md")
      .regular.map((x) => x.id)
      .sort();
  it("a chain note that another device wrote between the plan and the write is merged in, never overwritten", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A() });
    raced(r, chainNote(cat("penny", { market: "100009" }, [], [reg("other", 9, "2026-12-09")]), "Penny"));
    await r.migration.run();
    expect(ids(r)).toEqual(["a", "other"]);
  });
  it("an old note at the chain's path that the plan did not know is merged in as well (it is rewritten in place)", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A() });
    raced(r, beta(cat("penny", { market: "100009" }, [], [reg("other", 9, "2026-12-09")]), "Penny"));
    await r.migration.run();
    expect(ids(r)).toEqual(["a", "other"]);
    expect(noteKind(r.texts.get("Prices/Penny.md"))).toBe("chain");
  });
  it("an old note that only waits to be trashed again is no reason for the banner: the plan is empty and lists it under retry; the run tries again", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A(), "Prices/Penny Süd.md": PENNY_B() }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    const plan = await r.migration.plan();
    expect(plan.empty).toBe(true);
    expect(plan.retry).toEqual(["Prices/Penny Süd.md"]);
    r.app.fileManager.trashFile = async (f: TFile) =>
      void (r.trashed.push(f.path), r.texts.delete(f.path), r.files.delete(f.path));
    const done = await r.migration.run();
    expect(done.trashed).toEqual(["Prices/Penny Süd.md"]);
    expect((await r.migration.plan()).retry).toEqual([]);
  });
  it("the regions of every section and of every note survive: two Lidl stores in two regions, the note of the newer fetch is for the other market", async () => {
    const lidl = (market: string, region: string, fetched?: string) =>
      beta(cat("lidl", { market, region, ...(fetched ? { fetched } : {}) }), `Lidl ${market}`);
    const stores = `# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · a\n- Region: 901\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · b\n- Region: 902\n\n## Lidl C\n- Chain: lidl\n- Market: DE90003 · c\n- Region: 903\n`;
    const r = setup({
      "Stores.md": stores,
      "Prices/Lidl DE90001.md": lidl("DE90001", "901"),
      "Prices/Lidl DE90002.md": lidl("DE90002", "902", "2026-12-07T10:00"),
    });
    await r.migration.run();
    expect(read(r, "Prices/Lidl.md").header.regions?.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "DE90001", region: "901" },
      { id: "DE90002", region: "902" },
      { id: "DE90003", region: "903" },
    ]);
    const rows = readStops(r.texts.get("Stores.md") ?? "").rows;
    expect(rows.map((x) => x.stop.id)).toEqual(["DE90001", "DE90002", "DE90003"]);
    // the next run sees nothing to do
    expect((await r.migration.plan()).empty).toBe(true);
  });
  it("a chain that fails keeps the Stores note as it is, so no region is lost; the next run finds them all", async () => {
    const stores = `# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · a\n- Region: 901\n`;
    const r = setup({
      "Stores.md": stores,
      "Prices/Lidl DE90001.md": beta(cat("lidl", { market: "DE90001", region: "901" }), "Lidl DE90001"),
    });
    const create = r.vault.create;
    r.vault.create = async (p: string, t?: string) => {
      if (p === "Prices/Lidl.md") throw new Error("disk full");
      return create(p, t);
    };
    const done = await r.migration.run();
    expect(done).toMatchObject({ failed: ["Lidl"], storesWaiting: true, stops: 0 });
    expect(r.texts.get("Stores.md")).toBe(stores);
    expect((await r.migration.plan()).stores.regions).toEqual([{ chainId: "lidl", id: "DE90001", region: "901" }]);
    r.vault.create = create;
    const again = await r.migration.run();
    expect(again).toMatchObject({ failed: [], storesWaiting: false, stops: 1 });
    expect(read(r, "Prices/Lidl.md").header.regions).toEqual([{ id: "DE90001", region: "901" }]);
    expect(r.texts.get("Stores.md")).not.toMatch(/- Region:/);
  });
  it("an old note that changes between the check and the trash stays (it was not merged)", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A(), "Prices/Penny Süd.md": PENNY_B() });
    const read0 = r.vault.read;
    let n = 0;
    r.vault.read = async (f: TFile) => {
      const t = await read0(f);
      // the first reads (the check) see the plan's text; after the merge was read back the note grows
      return f.path === "Prices/Penny Süd.md" && ++n > 1 ? t + "\n" : t;
    };
    const done = await r.migration.run();
    expect(r.trashed).not.toContain("Prices/Penny Süd.md");
    expect(done.left).toContain("Prices/Penny Süd.md");
  });
  it("a listed note that a beta device wrote into since is merged again, not trashed unmerged", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A(), "Prices/Penny Süd.md": PENNY_B() }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    expect(read(r, "Prices/Penny.md").header.migratedLeft).toEqual(["Prices/Penny Süd.md"]);
    const grown = beta(cat("penny", { market: "100002" }, [], [reg("late", 2, "2026-12-07")]), "Penny Süd");
    r.texts.set("Prices/Penny Süd.md", grown);
    r.app.fileManager.trashFile = async (f: TFile) =>
      void (r.trashed.push(f.path), r.texts.delete(f.path), r.files.delete(f.path));
    await r.migration.run();
    expect(read(r, "Prices/Penny.md").regular.map((x) => x.id)).toContain("late");
    expect(r.trashed).toContain("Prices/Penny Süd.md");
  });
  it("a fetched note's trashed entry is dropped from migrated-left when its file is gone (D15)", async () => {
    const r = setup({ "Prices/Penny Köln.md": PENNY_A(), "Prices/Penny Süd.md": PENNY_B() }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    expect(read(r, "Prices/Penny.md").header.migratedLeft).toEqual(["Prices/Penny Süd.md"]);
    // the user deletes the left-over note by hand; the next write of the chain's note forgets the entry
    r.texts.delete("Prices/Penny Süd.md");
    r.files.delete("Prices/Penny Süd.md");
    await r.catalogs.update(chainOf("penny")!, (before) => {
      const p = parseCatalog(before);
      return p.ok ? p.catalog : undefined;
    });
    expect(read(r, "Prices/Penny.md").header.migratedLeft).toBeUndefined();
  });
});

/** A fetcher over the same vault: the transport answers with nothing and records what was asked. */
function fetcher(r: Env, stores = STORES): PriceFetcher {
  r.texts.set("Stores.md", stores);
  return new PriceFetcher({
    shoppingText: async () => "# List\n",
    enabled: () => true,
    storesText: async () => r.texts.get("Stores.md") ?? "",
    catalogs: r.catalogs,
    confirmation: { load: () => true, save: () => undefined },
    now: () => TODAY,
    transport: async (url) => {
      r.asked.push(url);
      return { status: 404, text: "", headers: {}, bytes: 0 };
    },
  });
}

describe("the regions of the sections are lost nowhere (D15)", () => {
  const OLD_A = () => beta(cat("penny", { market: "100001" }, [], [reg("a", 1, "2026-12-01")]), "Penny Köln");
  const OLD_B = () => beta(cat("penny", { market: "100002" }, [], [reg("b", 2, "2026-12-02")]), "Penny Süd");
  const regionLines = (r: Env) => (r.texts.get("Stores.md")?.match(/- Region:/g) ?? []).length;
  it("a chain blocked by a note of another owner keeps the region lines in the Stores note, which is left as it is", async () => {
    const mine = "# My own note\n\nnot ours\n";
    const r = setup({ "Prices/Penny.md": mine, "Prices/Penny Köln.md": OLD_A() });
    const done = await r.migration.run();
    expect(done).toMatchObject({ storesWaiting: true, stops: 0 });
    expect(r.texts.get("Stores.md")).toBe(STORES);
    expect(r.texts.get("Prices/Penny.md")).toBe(mine);
  });
  it("a chain note of ours that is damaged (nothing to merge, no old note) keeps them as well", async () => {
    const damaged = chainNote(cat("penny", {}, [], [reg("x", 1, "2026-12-01")]), "Penny").replace(
      "regular: 1",
      "regular: 9",
    );
    const r = setup({ "Prices/Penny.md": damaged });
    const done = await r.migration.run();
    expect(done.storesWaiting).toBe(true);
    expect(regionLines(r)).toBe(2);
    expect(r.texts.get("Prices/Penny.md")).toBe(damaged);
  });
  it("a chain that only waits to trash again gets the regions into its note first; then the section loses them", async () => {
    const r = setup({ "Prices/Penny Köln.md": OLD_A(), "Prices/Penny Süd.md": OLD_B() }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    // the chain's note loses its regions (a device without them wrote it), the sections are back
    const note = read(r, "Prices/Penny.md");
    const { regions: _regions, ...header } = note.header;
    r.texts.set("Prices/Penny.md", chainNote({ ...note, header }, "Penny"));
    r.texts.set("Stores.md", STORES);
    const plan = await r.migration.plan();
    expect(plan.empty).toBe(false);
    expect(plan.notes.merges.find((m) => m.chain.id === "penny")).toMatchObject({
      regionsOnly: true,
      retry: ["Prices/Penny Süd.md"],
    });
    r.app.fileManager.trashFile = async (f: TFile) =>
      void (r.trashed.push(f.path), r.texts.delete(f.path), r.files.delete(f.path));
    const done = await r.migration.run(plan.basis);
    expect(done).toMatchObject({ storesWaiting: false, failed: [] });
    expect(read(r, "Prices/Penny.md").header.regions).toEqual([
      { id: "100001", region: "12A-03-45" },
      { id: "100002", region: "12A-03-45" },
    ]);
    expect(regionLines(r)).toBe(0);
    expect(r.trashed).toContain("Prices/Penny Süd.md");
  });
  it("a retry that the dialog did not show merges and rewrites nothing: a new old note that appeared by sync stays", async () => {
    const r = setup({ "Prices/Penny Köln.md": OLD_A(), "Prices/Penny Süd.md": OLD_B() }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    const plan = await r.migration.plan();
    expect(plan.retry).toEqual(["Prices/Penny Süd.md"]);
    const fresh = beta(cat("penny", { market: "100003" }, [], [reg("new", 3, "2026-12-07")]), "Penny Nord");
    r.texts.set("Prices/Penny Nord.md", fresh);
    r.files.set("Prices/Penny Nord.md", r.files.get("Prices/Penny Süd.md")!);
    const before = new Map(r.texts);
    const done = await r.migration.run(plan.basis);
    expect(done).toMatchObject({ changed: true, merged: [], trashed: [] });
    expect(r.texts).toEqual(before);
    expect(read(r, "Prices/Penny.md").regular.map((x) => x.id)).not.toContain("new");
  });
  it("a newer pause that an old device wrote into a listed note is merged again, not trashed (attempt, unlisted, offers)", async () => {
    const r = setup({ "Prices/Penny Köln.md": OLD_A(), "Prices/Penny Süd.md": OLD_B() }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    const paused = beta(
      cat(
        "penny",
        { market: "100002", attempt: { day: "2026-12-08", result: "blocked" } },
        [],
        [reg("b", 2, "2026-12-02")],
      ),
      "Penny Süd",
    );
    r.texts.set("Prices/Penny Süd.md", paused);
    r.texts.set("Stores.md", STORES);
    const plan = await r.migration.plan();
    expect(plan.retry).toEqual([]);
    expect(plan.notes.merges.find((m) => m.chain.id === "penny")?.sources.length).toBeGreaterThan(1);
  });
});

describe("review round: blocked chains with only a section region, covered pause, sync in between", () => {
  const STORES_LIDL = "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · a\n- Region: 901\n";
  it("a foreign chain note with only a section region: the dialog names the chain, the result names it instead of a bare 'switch again'", async () => {
    const mine = "# My own note\n\nnot ours\n";
    const r = setup({ "Stores.md": STORES_LIDL, "Prices/Lidl.md": mine });
    const plan = await r.migration.plan();
    expect(plan.notes.blocked).toMatchObject([{ chain: { name: "Lidl" }, path: "Prices/Lidl.md", why: "foreign" }]);
    expect(
      migrateSections(plan, "en")
        .flatMap((s) => s.lines)
        .join("\n"),
    ).toContain("Lidl: Prices/Lidl.md");
    const done = await r.migration.run(plan.basis);
    expect(done).toMatchObject({ storesWaiting: true, waitingChains: ["Lidl"] });
    expect(r.texts.get("Stores.md")).toBe(STORES_LIDL);
    expect(r.texts.get("Prices/Lidl.md")).toBe(mine);
  });
  it("a damaged chain note with only a section region: named in the dialog and the result, not rewritten", async () => {
    const damaged = chainNote(cat("lidl", {}, [], [reg("x", 1, "2026-12-01")]), "Lidl").replace(
      "regular: 1",
      "regular: 9",
    );
    const r = setup({ "Stores.md": STORES_LIDL, "Prices/Lidl.md": damaged });
    const plan = await r.migration.plan();
    expect(plan.notes.blocked).toMatchObject([{ chain: { name: "Lidl" }, why: "unreadable" }]);
    expect(
      migrateSections(plan, "en")
        .flatMap((s) => s.lines)
        .join("\n"),
    ).toContain("cannot be read");
    const done = await r.migration.run(plan.basis);
    expect(done).toMatchObject({ storesWaiting: true, waitingChains: ["Lidl"] });
    expect(r.texts.get("Prices/Lidl.md")).toBe(damaged);
  });
  it("an old note's running pause does not hide a newer ok attempt in the chain note: it stays a retry, no merge, the attempt is kept", async () => {
    const A = beta(cat("penny", { market: "100001" }, [], [reg("a", 1, "2026-12-01")]), "Penny Köln");
    const B = beta(cat("penny", { market: "100002" }, [], [reg("b", 2, "2026-12-02")]), "Penny Süd");
    const r = setup({ "Prices/Penny Köln.md": A, "Prices/Penny Süd.md": B }, "en", {
      trashFails: ["Prices/Penny Süd.md"],
    });
    await r.migration.run();
    const note = read(r, "Prices/Penny.md");
    const header = { ...note.header, attempt: { day: "2026-12-09", result: "ok" as const } };
    const kept = chainNote({ ...note, header }, "Penny");
    r.texts.set("Prices/Penny.md", kept);
    r.texts.set(
      "Prices/Penny Süd.md",
      beta(
        cat(
          "penny",
          { market: "100002", attempt: { day: "2026-12-08", result: "blocked" } },
          [],
          [reg("b", 2, "2026-12-02")],
        ),
        "Penny Süd",
      ),
    );
    r.texts.set("Stores.md", "# Stores\n");
    const plan = await r.migration.plan();
    expect(plan.retry).toEqual(["Prices/Penny Süd.md"]);
    expect(plan.notes.merges.find((m) => m.chain.id === "penny")?.sources).toEqual([]);
    r.app.fileManager.trashFile = async (f: TFile) => void (r.texts.delete(f.path), r.files.delete(f.path));
    await r.migration.run(plan.basis);
    expect(read(r, "Prices/Penny.md").header.attempt).toEqual({ day: "2026-12-09", result: "ok" });
  });
  it("a section with a region that appears in the Stores note after the check (a sync) is not converted: the note stays, the run waits", async () => {
    const r = setup({
      "Stores.md": STORES_LIDL,
      "Prices/Lidl DE90001.md": beta(cat("lidl", { market: "DE90001", region: "901" }), "Lidl DE90001"),
    });
    const late = "\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · b\n- Region: 902\n";
    const base = r.vault.process;
    r.vault.process = async (f: TFile, change: (t: string) => string) => {
      if (f.path === "Stores.md") r.texts.set("Stores.md", (r.texts.get("Stores.md") ?? "") + late);
      return base(f, change);
    };
    const done = await r.migration.run();
    expect(done.storesWaiting).toBe(true);
    expect(r.texts.get("Stores.md")).toBe(STORES_LIDL + late);
  });
});
