// Rule (3) and the notes (#337, ADR 0012 D8, D9): a note of the reference fetch alone carries no candidacy, a failed search keeps an earlier complete one, an
// explicit `no` is not undone, an old note without a target carries nothing, and the reference fetch asks for what the page lacks.
import { describe, expect, it } from "vitest";
import { referenceItems } from "../src/fetchReference";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { parseCatalog } from "../src/priceCatalog";
import type { ChainSource } from "../src/chains/types";
import { mergeRun } from "../src/fetchMerge";
import { recordSearch, searchesFor } from "../src/searchState";
import { planInput } from "../src/shopPlanItems";

const TODAY = "2026-12-02";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const note = (rows: string[] = []) =>
  `---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n\n## Prices\n\n${PRICE}`;
const reg = (product: string, price: number, amount: string): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: product,
  page: "",
});
const cat = (chain: string, name: string, over: { reference?: true; fetched?: string } = {}): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        ...(over.reference ? { reference: true as const } : {}),
        ...((over.fetched ?? "2026-12-01T10:00") ? { fetched: over.fetched ?? "2026-12-01T10:00" } : {}),
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: [],
      },
      offers: [],
      regular: [reg("Vollmilch", 1, "1 l")],
    },
    name,
    "en",
  );
const LIST = "# List\n\n- [ ] 1 l Milch\n";
const plan = (text: string, catalogs: Record<string, string>, searches: Record<string, "none" | "failed">) =>
  planInput(LIST, text, { catalogs, today: TODAY, searches });
const names = (i: ReturnType<typeof planInput>) => i.stores.map((s) => s.name);

describe("a note of the reference fetch alone", () => {
  it("is written with its mark and read back", () => {
    const text = cat("aldi-nord", "Aldi Nord", { reference: true });
    expect(text).toContain("reference: true");
    const read = parseCatalog(text);
    expect(read.ok && read.catalog.header.reference).toBe(true);
    expect(cat("aldi-nord", "Aldi Nord")).not.toContain("reference:");
  });
  it("Köln, Aldi Nord's search failed: a candidate by rule (3) with or without a note, the reference note does not change that", () => {
    const c = { "aldi-nord": cat("aldi-nord", "Aldi Nord", { reference: true }) };
    expect(names(plan(note(), c, { "aldi-nord": "failed" }))).toEqual(["Aldi Nord"]);
    expect(names(plan(note(), {}, { "aldi-nord": "failed" }))).toEqual(["Aldi Nord"]);
    // no answer of a search: a note of the reference fetch alone is no store
    expect(names(plan(note(), c, {}))).toEqual([]);
    expect(plan(note(), c, {}).reference?.map((s) => s.id)).toEqual(["aldi-nord"]);
  });
  it("the same note of a normal fetch, with a failed search, is a candidate (not on the route)", () => {
    const c = { "aldi-nord": cat("aldi-nord", "Aldi Nord") };
    expect(names(plan(note(), c, { "aldi-nord": "failed" }))).toEqual(["Aldi Nord"]);
  });
  it("also a chain with all its stops out of the radius: the reference note carries nothing without a failed search", () => {
    const rows = ["| Aldi Nord | Aldi Nord Weit | x | 53.55000, 10.00000 | | auto |"];
    const c = { "aldi-nord": cat("aldi-nord", "Aldi Nord", { reference: true }) };
    expect(names(plan(note(rows), c, {}))).toEqual([]);
    expect(names(plan(note(rows), c, { "aldi-nord": "failed" }))).toEqual(["Aldi Nord"]);
  });
});

describe("a failed search and an earlier complete one", () => {
  const home = { lat: 50.94, lng: 6.96 };
  const rep = (status: "none" | "failed") => ({ id: "aldi-nord", status, incomplete: false });
  it("a `failed` of the same place and radius does not overwrite a `none`; a `none` overwrites a `failed`", () => {
    const none = recordSearch(undefined, home, 15, [rep("none")], TODAY);
    const after = recordSearch(none, home, 15, [rep("failed")], TODAY);
    expect(searchesFor(after, home, 15)).toEqual({ "aldi-nord": "none" });
    const failed = recordSearch(undefined, home, 15, [rep("failed")], TODAY);
    expect(searchesFor(recordSearch(failed, home, 15, [rep("none")], TODAY), home, 15)).toEqual({
      "aldi-nord": "none",
    });
    // another place does not inherit it
    const other = recordSearch(none, { lat: 51, lng: 7 }, 15, [rep("failed")], TODAY);
    expect(searchesFor(other, { lat: 51, lng: 7 }, 15)).toEqual({ "aldi-nord": "failed" });
  });
});

describe("an explicit `no`", () => {
  const c = { penny: cat("penny", "Penny") };
  it("a chain with a `no` row and none in use stays out when its search failed; with `auto` rows only it stays in", () => {
    const off = ["| Penny | Penny Nord | x | 50.95000, 6.96000 | 100001 | no |"];
    expect(names(plan(note(off), c, { penny: "failed" }))).toEqual([]);
    expect(plan(note(off), c, { penny: "failed" }).searchFailed).toEqual([]);
    const far = ["| Penny | Penny Weit | x | 53.55000, 10.00000 | 100001 | auto |"];
    expect(names(plan(note(far), c, { penny: "failed" }))).toEqual(["Penny"]);
    // "switched off" means all stops are `no` (ADR (b)): one `no` row beside an `auto` row outside the radius does not switch the chain off
    const mixed = [...far, "| Penny | Penny Nord | x | 50.95000, 6.96000 | 100002 | no |"];
    expect(names(plan(note(mixed), c, { penny: "failed" }))).toEqual(["Penny"]);
    const allOff = [...off, "| Penny | Penny Süd | x | 50.90000, 6.96000 | 100003 | no |"];
    expect(names(plan(note(allOff), c, { penny: "failed" }))).toEqual([]);
  });
});

describe("the age of a note without a target", () => {
  it("carries rule (3) for 14 days after its last fetch, not longer", () => {
    const rows = ["| Kaufland | Kaufland Weit | x | 53.55000, 10.00000 | DE1 | auto |"];
    const young = { kaufland: cat("kaufland", "Kaufland", { fetched: "2026-11-18T10:00" }) };
    const old = { kaufland: cat("kaufland", "Kaufland", { fetched: "2026-11-17T10:00" }) };
    expect(names(plan(note(rows), young, { kaufland: "failed" }))).toEqual(["Kaufland"]);
    expect(names(plan(note(rows), old, { kaufland: "failed" }))).toEqual([]);
    // a chain that needs no market has no age limit: it can be fetched without a stop
    expect(names(plan(note(), old, { "aldi-sued": "failed", kaufland: "failed" }))).toEqual(["Aldi Süd"]);
  });
  it("Aldi Süd, no note on this device, Overpass failed, ticked: a candidate, not on the route", () => {
    const i = plan(note(), {}, { "aldi-sued": "failed" });
    expect(names(i)).toEqual(["Aldi Süd"]);
    expect(i.stores[0].at).toBeUndefined();
    expect(i.stores[0].stop).toBeUndefined();
    // without any answer and without a note of its own it is none; a complete empty answer drops it
    expect(names(plan(note(), {}, {}))).toEqual([]);
    expect(names(plan(note(), {}, { "aldi-sued": "none" }))).toEqual([]);
  });
});

describe("the items the reference fetch asks for", () => {
  const pennyOnly = (rows: string[]): string => note(rows);
  const texts = { penny: cat("penny", "Penny") };
  const list = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n";
  it("are the items no candidate prices", () => {
    const text = pennyOnly(["| Penny | Penny Nord | x | 50.95000, 6.96000 | 100001 | auto |"]);
    expect(referenceItems(list, text, texts, TODAY).map((w) => w.name)).toEqual(["Mehl"]);
  });
  it("leave out an item that a candidate outside the best plan prices, and take the stored search answer like the page", () => {
    // Kaufland is a candidate only through its failed search (stored on the device); its price for Mehl means Mehl is no reference item.
    const kauf = formatCatalog(
      {
        header: {
          chain: "kaufland",
          format: "chain",
          fetched: "2026-12-01T10:00",
          week: { from: "2026-11-30", until: "2026-12-06" },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [reg("Weizenmehl", 0.9, "1 kg")],
      },
      "Kaufland",
      "en",
    );
    const cats = { ...texts, kaufland: kauf };
    const text = pennyOnly(["| Penny | Penny Nord | x | 50.95000, 6.96000 | 100001 | auto |"]);
    expect(referenceItems(list, text, cats, TODAY).map((w) => w.name)).toEqual(["Mehl"]);
    const record = recordSearch(
      undefined,
      { lat: 50.94, lng: 6.96 },
      15,
      [{ id: "kaufland", status: "failed", incomplete: true }],
      TODAY,
    );
    expect(referenceItems(list, text, cats, TODAY, undefined, record)).toEqual([]);
  });
});

describe("the mark of the reference fetch in the note it writes", () => {
  const chain: ChainSource = {
    id: "aldi-nord",
    name: "Aldi Nord",
    parser: "aldi-nord@1",
    hosts: ["www.aldi-nord.de"],
    needsMarket: false,
    fetchOffers: async () => ({ status: "ok", products: [], urls: [] }),
  };
  const run = (reference?: true) => ({
    chain,
    market: null,
    today: TODAY,
    stamp: "2026-12-02T10:00",
    wanted: [],
    ...(reference ? { reference } : {}),
  });
  it("a reference run marks a new note and keeps the mark; a normal run removes it; a reference run does not mark a note of a normal fetch", () => {
    const first = mergeRun("", run(true)).catalog;
    expect(first.header.reference).toBe(true);
    const text = formatCatalog(first, "Aldi Nord", "en");
    expect(mergeRun(text, run(true)).catalog.header.reference).toBe(true);
    expect(mergeRun(text, run()).catalog.header.reference).toBeUndefined();
    const normal = formatCatalog(mergeRun("", run()).catalog, "Aldi Nord", "en");
    expect(mergeRun(normal, run(true)).catalog.header.reference).toBeUndefined();
  });
});
