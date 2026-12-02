// The fetched-prices note (#238, ADR 0012): reading and writing its format, the invariants that make a note unreadable, what a rewrite
// keeps of one, and hostile cells. All notes here are self-written.
import { describe, expect, it } from "vitest";
import { isCatalogText, parseCatalog, salvageRegular, type PriceCatalog } from "../src/priceCatalog";
import { catalogId, formatCatalog } from "../src/priceCatalogWrite";

const WEEK = { from: "2026-11-30", until: "2026-12-06" };

function sample(over: Partial<PriceCatalog> = {}): PriceCatalog {
  return {
    header: {
      chain: "penny",
      market: "1930734",
      region: "15A-02-35",
      fetched: "2026-12-01T18:04",
      week: WEEK,
      preview: { from: "2026-12-07", until: "2026-12-13" },
      attempt: { day: "2026-12-01", result: "ok" },
      baseline: 120,
      sources: ["https://www.penny.de/angebote/2026-49/15A-02-35"],
      parser: "penny@1",
      misses: [{ key: "zwiebel", day: "2026-11-20" }],
    },
    offers: [
      {
        product: "Gemüsezwiebeln",
        brand: "",
        price: 1.99,
        appPrice: 1.79,
        amount: "2 kg",
        unitPrice: "1 kg = 1.00",
        deposit: 0,
        from: "2026-11-30",
        until: "2026-12-05",
        id: "zw-1",
      },
      {
        product: "Butter",
        brand: "Milram",
        appPrice: 1.49,
        amount: "250 g",
        unitPrice: "",
        from: "2026-12-07",
        until: "2026-12-12",
        id: "bu-1",
      },
    ],
    regular: [
      {
        product: "Zwiebeln",
        brand: "",
        price: 1.29,
        amount: "1 kg",
        unitPrice: "",
        seen: "2026-12-01",
        kind: "regular",
        id: "zw-r",
        page: "/p/zwiebeln-1kg",
      },
      {
        product: "Butter",
        brand: "Milram",
        price: 1.99,
        amount: "250 g",
        unitPrice: "",
        seen: "2026-12-01",
        kind: "earlier",
        id: "bu-e",
        page: "",
      },
    ],
    ...over,
  };
}

/** The note with one line of it replaced. */
const edit = (text: string, from: string | RegExp, to: string): string => {
  const next = text.replace(from, to);
  expect(next).not.toBe(text);
  return next;
};

describe("write and read", () => {
  it("reads back what it wrote, in both languages", () => {
    for (const lang of ["en", "de"] as const) {
      const text = formatCatalog(sample(), "Penny Eigelstein", lang);
      const read = parseCatalog(text);
      expect(read).toEqual({ ok: true, catalog: sample() });
    }
  });
  it("has the front matter, the banner and the two sections the ADR names", () => {
    const text = formatCatalog(sample(), "Penny Eigelstein", "en");
    expect(text.startsWith("---\nbetter-cooking: fetched-prices\nchain: penny\n")).toBe(true);
    expect(text).toContain('market: "1930734"');
    expect(text).toContain("week: 2026-11-30..2026-12-06");
    expect(text).toContain('misses:\n  - "zwiebel 2026-11-20"');
    expect(text).toContain("offers: 2\nregular: 2\n---");
    expect(text).toContain("# Penny Eigelstein: fetched prices");
    expect(text).toContain("Changes in this note are overwritten");
    expect(text).toContain("## Offers");
    expect(text).toContain(
      "| Product | Brand | Price | App price | Amount | Unit price | Deposit | From | Until | Id |",
    );
    expect(text).toContain("## Regular prices");
    expect(text).toContain("| Product | Brand | Price | Amount | Unit price | Deposit | Seen | Kind | Id | Page |");
  });
  it("writes the German headings, headers and banner for a German note", () => {
    const text = formatCatalog(sample(), "Penny", "de");
    expect(text).toContain("## Angebote");
    expect(text).toContain("## Regelpreise");
    expect(text).toContain("| Produkt | Marke | Preis | App-Preis | Menge | Grundpreis | Pfand | Ab | Bis | Id |");
    expect(text).toContain("werden überschrieben");
  });
  it("reads a note written by hand with only what is required", () => {
    const text = [
      "---",
      "better-cooking: fetched-prices",
      "chain: aldi-nord",
      "week: 2026-11-30..2026-12-06",
      "offers: 1",
      "regular: 1",
      "---",
      "# Aldi",
      "",
      "## Offers",
      "| Product | Price | From | Until | Id |",
      "| --- | --- | --- | --- | --- |",
      "| Milch 1 l | 0.99 | 2026-11-30 | 2026-12-06 | m1 |",
      "",
      "## Regular prices",
      "| Product | Price | Seen | Kind | Id |",
      "| --- | --- | --- | --- | --- |",
      "| Mehl 1 kg | 1.19 | 2026-11-20 | regular | f1 |",
    ].join("\n");
    const read = parseCatalog(text);
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.catalog.offers[0]).toMatchObject({ product: "Milch 1 l", price: 0.99, amount: "", brand: "" });
      expect(read.catalog.regular[0]).toMatchObject({ kind: "regular", page: "" });
    }
  });
  it("reads CRLF line ends", () => {
    const text = formatCatalog(sample(), "Penny", "en").replace(/\n/g, "\r\n");
    expect(parseCatalog(text).ok).toBe(true);
  });
  it("writes a catalog without any row and without a week", () => {
    const empty: PriceCatalog = { header: { chain: "aldi-nord", sources: [], misses: [] }, offers: [], regular: [] };
    const read = parseCatalog(formatCatalog(empty, "Aldi", "en"));
    expect(read).toEqual({ ok: true, catalog: empty });
  });
});

describe("what the writer leaves out", () => {
  it("writes only rows that read back: doubled Ids, offers outside the weeks, bad numbers, over-long nothing", () => {
    const c = sample();
    c.offers.push({ ...c.offers[0] }); // same Id
    c.offers.push({ ...c.offers[0], id: "late", from: "2026-12-20", until: "2026-12-25" }); // outside both weeks
    c.offers.push({ ...c.offers[0], id: "neg", price: -1 });
    c.regular.push({ ...c.regular[0], id: "bad kind", seen: "yesterday" });
    c.regular.push({ ...c.regular[1], id: "e2", page: "https://evil.example/x" }); // an earlier row has no page
    const read = parseCatalog(formatCatalog(c, "Penny", "en"));
    expect(read).toEqual({ ok: true, catalog: sample() });
  });
  it("keeps the newest of two regular rows with one Id, and never an Id the offers have", () => {
    const c = sample();
    c.regular.push({ ...c.regular[0], price: 1.19, seen: "2026-12-02" });
    c.regular.push({ ...c.regular[0], id: "zw-1" });
    const read = parseCatalog(formatCatalog(c, "Penny", "en"));
    expect(read.ok && read.catalog.regular.map((r) => [r.id, r.price])).toEqual([
      ["zw-r", 1.19],
      ["bu-e", 1.99],
    ]);
  });
  it("drops a source that is no https address and an invalid market", () => {
    const c = sample();
    c.header.sources = ["http://x.example/a", "https://ok.example/a", "javascript:alert(1)", "https://x.example/<b>"];
    c.header.market = "bad market!";
    const read = parseCatalog(formatCatalog(c, "Penny", "en"));
    expect(read.ok && read.catalog.header.sources).toEqual(["https://ok.example/a"]);
    expect(read.ok && read.catalog.header.market).toBeUndefined();
  });
  it("holds at most 1500 rows: all offers, then the newest regular rows", () => {
    const offers = Array.from({ length: 100 }, (_, i) => ({ ...sample().offers[0], id: `o${i}` }));
    const regular = Array.from({ length: 1500 }, (_, i) => ({
      ...sample().regular[0],
      id: `r${i}`,
      seen: i < 100 ? "2026-10-01" : "2026-12-01",
    }));
    const read = parseCatalog(formatCatalog(sample({ offers, regular }), "Penny", "en"));
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.catalog.offers).toHaveLength(100);
      expect(read.catalog.regular).toHaveLength(1400);
      expect(read.catalog.regular.every((r) => r.seen === "2026-12-01")).toBe(true);
    }
  });
});

describe("hostile cells", () => {
  const hostile = [
    "a | b | c",
    "[[Secret note]] and ![[embed]]",
    "# Offers",
    "## Regular prices",
    "- [ ] task",
    "> quote",
    "---",
    "<script>alert(1)</script>",
    "[x](obsidian://open?vault=a)",
    "javascript:alert(1)",
    "`inline` ```fence",
    "a\nb\r\nc",
    "key:: value",
    "%% comment %%",
    "\\| already escaped \\\\|",
    "1. numbered",
  ];
  it("stays inside its cell, its row and its section, and reads back as one harmless line", () => {
    const c = sample();
    c.offers = hostile.map((product, i) => ({
      ...c.offers[0],
      product,
      brand: product,
      unitPrice: product,
      id: `h${i}`,
    }));
    c.regular = hostile.map((product, i) => ({ ...c.regular[0], product, brand: product, id: `g${i}` }));
    const text = formatCatalog(c, "Evil | [[Store]] <b>", "en");
    const read = parseCatalog(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.catalog.offers).toHaveLength(hostile.length);
    expect(read.catalog.regular).toHaveLength(hostile.length);
    for (const row of [...read.catalog.offers, ...read.catalog.regular]) {
      expect(row.product).not.toMatch(/[\r\n]/);
      expect(row.product).not.toMatch(/\[\[|\]\]|<script|<\/|\]\(/);
      expect(row.product.length).toBeGreaterThan(0);
    }
    // Below the front matter every line is blank, the title, the banner, a heading or a table row: nothing a cell could have started.
    const body = text.split("\n").slice(text.split("\n").indexOf("---", 1) + 1);
    expect(body.filter((l) => l.trim() && !/^(# |## |> |\|)/.test(l))).toEqual([]);
    expect(text.split("\n").filter((l) => /^#{1,2} /.test(l))).toEqual([
      "# Evil | [​[Store]​] < b>: fetched prices",
      "## Offers",
      "## Regular prices",
    ]);
    expect(text).not.toContain("<script");
    expect(text).not.toContain("[[Secret");
  });
  it("is the same text after reading and writing again (no growing backslashes, no active inline code)", () => {
    const c = sample();
    const texts = [
      ...hostile,
      "`$= dv.pages()` and `x`",
      "`start",
      "a\\`b",
      "\\`lead",
      "2 `` 3",
      "\\\\`x",
      "\\`$= dv.pages() //\\`",
    ];
    c.offers = texts.map((product, i) => ({
      ...c.offers[0],
      product,
      brand: product,
      unitPrice: product,
      id: `h${i}`,
    }));
    c.regular = texts.map((product, i) => ({ ...c.regular[0], product, brand: product, id: `g${i}` }));
    const once = formatCatalog(c, "Penny", "en");
    const read = parseCatalog(once);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const twice = formatCatalog(read.catalog, "Penny", "en");
    expect(twice).toBe(once);
    const again = parseCatalog(twice);
    expect(again.ok && again.catalog).toEqual(read.catalog);
    // The text is read as it was typed, and every backtick in the note is escaped.
    expect(read.catalog.offers[texts.indexOf("`$= dv.pages()` and `x`") + 0].product).toBe("`$= dv.pages()` and `x`");
    // Every backtick sits behind an odd number of backslashes (an even number would leave it active).
    expect(once).not.toMatch(/(^|[^\\])(\\\\)*`/m);
    const dv = "\\`$= dv.pages() //\\`";
    c.offers[0].product = dv;
    const dvRead = parseCatalog(formatCatalog(c, "Penny", "en"));
    expect(dvRead.ok && dvRead.catalog.offers[0].product).toBe(dv);
    expect(formatCatalog(c, "Penny", "en")).not.toMatch(/(^|[^\\])(\\\\)*`/m);
  });
  it("cuts long texts", () => {
    const c = sample();
    c.offers[0].product = "x".repeat(500);
    c.offers[0].brand = "y".repeat(500);
    const read = parseCatalog(formatCatalog(c, "Penny", "en"));
    expect(read.ok && read.catalog.offers[0].product).toHaveLength(120);
    expect(read.ok && read.catalog.offers[0].brand).toHaveLength(40);
  });
  it("treats a hand-written cell with an unescaped pipe as a damaged row", () => {
    const text = edit(
      formatCatalog(sample(), "Penny", "en"),
      "| Butter | Milram | 1.99 |",
      "| Butter | Mil | ram | 1.99 |",
    );
    expect(parseCatalog(text)).toEqual({ ok: false, problem: "row" });
  });
  it("does not read a heading or table that sits in a code fence", () => {
    const text = formatCatalog(sample(), "Penny", "en");
    const fenced = text.replace("## Regular prices", "```\n## Regular prices\n```\n\n## Regular prices");
    expect(parseCatalog(fenced).ok).toBe(true);
    const only = text.replace("## Regular prices", "```\n## Regular prices");
    expect(parseCatalog(only).ok).toBe(false);
  });
});

describe("a note that breaks an invariant is unreadable", () => {
  const good = formatCatalog(sample(), "Penny", "en");
  const bad = (text: string) => {
    const read = parseCatalog(text);
    return read.ok ? "ok" : read.problem;
  };
  it("is readable as written", () => expect(bad(good)).toBe("ok"));
  it("without a front matter", () => expect(bad("# Penny\n\n## Offers\n")).toBe("format"));
  it("of another kind", () => expect(bad("---\ntitle: x\n---\n# x")).toBe("foreign"));
  it("with a value that is not in its exact form", () => {
    expect(bad(edit(good, "chain: penny", "chain: Penny Markt!"))).toBe("header");
    expect(bad(edit(good, "week: 2026-11-30..2026-12-06", "week: 2026-12-06..2026-11-30"))).toBe("header");
    expect(bad(edit(good, "fetched: 2026-12-01T18:04", "fetched: gestern"))).toBe("header");
    expect(bad(edit(good, "result: ok", "result: fine"))).toBe("header");
    expect(bad(edit(good, / {2}- "https:[^\n]*/, '  - "http://plain.example/"'))).toBe("header");
    expect(bad(edit(good, "regular: 2", "regular: two"))).toBe("header");
    expect(bad(edit(good, "chain: penny\n", "chain: penny\nchain: aldi\n"))).toBe("format");
  });
  it("with an attempt that has no result", () => expect(bad(edit(good, "result: ok\n", ""))).toBe("header"));
  it("with two offers sections or none", () => {
    expect(bad(`${good}\n## Offers\n`)).toBe("sections");
    expect(bad(edit(good, "## Offers", "## Something"))).toBe("sections");
  });
  it("with two regular sections", () => expect(bad(`${good}\n## Regelpreise\n`)).toBe("sections"));
  it("without the table, or with a table that lacks a required column", () => {
    expect(bad(edit(good, /\| Product \| Brand \| Price \| App price[^\n]*\n\| ---[^\n]*\n/, ""))).toBe("table");
    expect(
      bad(
        edit(
          good,
          "| Id |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
          "| Number |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        ),
      ),
    ).toBe("table");
  });
  it("with a row that is not valid", () => {
    expect(bad(edit(good, "| 1.99 | 1.79 |", "| 1,99 | 1.79 |"))).toBe("row");
    expect(bad(edit(good, "| 1.99 | 1.79 |", "| 0 | 1.79 |"))).toBe("row");
    expect(bad(edit(good, "| 2026-11-30 | 2026-12-05 |", "| 2026-11-30 | 5.12. |"))).toBe("row");
    expect(bad(edit(good, "| regular | zw-r |", "| sale | zw-r |"))).toBe("row");
    expect(bad(edit(good, "| 2 kg |", "| two kilos |"))).toBe("row");
    expect(bad(edit(good, "| zw-1 |", "| zw 1 |"))).toBe("row");
  });
  it("with an earlier row that has a product page, or a page that is no path", () => {
    expect(bad(edit(good, "| earlier | bu-e |  |", "| earlier | bu-e | /p/butter |"))).toBe("row");
    expect(bad(edit(good, "/p/zwiebeln-1kg", "https://evil.example/x"))).toBe("row");
    expect(bad(edit(good, "/p/zwiebeln-1kg", "//evil.example/x"))).toBe("row");
  });
  it("with a row that has a cell too few or too many", () => {
    expect(bad(edit(good, "| zw-1 |", "|"))).toBe("row");
    expect(bad(edit(good, "| zw-1 |", "| zw-1 | extra |"))).toBe("row");
  });
  it("with an Id twice", () => expect(bad(edit(good, "| bu-e |", "| zw-1 |"))).toBe("ids"));
  it("with row counts that do not match", () => {
    expect(bad(edit(good, "offers: 2", "offers: 3"))).toBe("counts");
    expect(bad(edit(good, "regular: 2", "regular: 1"))).toBe("counts");
  });
  it("with an offer outside the offer week and the preview week", () => {
    expect(bad(edit(good, "| 2026-11-30 | 2026-12-05 |", "| 2026-10-01 | 2026-10-05 |"))).toBe("week");
    expect(bad(edit(good, "preview: 2026-12-07..2026-12-13\n", ""))).toBe("week");
  });
  it("accepts an offer that only overlaps the week", () => {
    expect(bad(edit(good, "| 2026-11-30 | 2026-12-05 |", "| 2026-11-01 | 2026-11-30 |"))).toBe("ok");
  });
  it("with more than 1500 rows", () => {
    const rows = Array.from({ length: 1501 }, (_, i) => `| Mehl ${i} | 1.00 | 2026-12-01 | regular | m${i} |`);
    const text = [
      "---",
      "better-cooking: fetched-prices",
      "chain: penny",
      "offers: 0",
      "regular: 1501",
      "---",
      "## Offers",
      "| Product | Price | From | Until | Id |",
      "| --- | --- | --- | --- | --- |",
      "## Regular prices",
      "| Product | Price | Seen | Kind | Id |",
      "| --- | --- | --- | --- | --- |",
      ...rows,
    ].join("\n");
    expect(bad(text)).toBe("size");
  });
});

describe("what the next fetch keeps of an unreadable note", () => {
  it("keeps every valid regular row, one per Id with the newest Seen, and never offers", () => {
    const text = formatCatalog(sample(), "Penny", "en")
      .replace("offers: 2", "offers: 9") // breaks the counts
      .replace("| zw-r |", "| zw-r2 |")
      .replace("| Zwiebeln |", "| Zwiebeln neu |");
    expect(parseCatalog(text).ok).toBe(false);
    const dup = `${text}\n| Zwiebeln alt | | 1.50 | 1 kg | | | 2026-11-01 | regular | zw-r2 | |`;
    const kept = salvageRegular(dup);
    expect(kept.map((r) => [r.id, r.product])).toEqual([
      ["zw-r2", "Zwiebeln neu"],
      ["bu-e", "Butter"],
    ]);
  });
  it("leaves out a row with an invalid cell and keeps the others", () => {
    const text = edit(formatCatalog(sample(), "Penny", "en"), "| 1.29 |", "| cheap |");
    expect(salvageRegular(text).map((r) => r.id)).toEqual(["bu-e"]);
  });
  it("keeps nothing when the regular section cannot be read", () => {
    expect(salvageRegular(edit(formatCatalog(sample(), "Penny", "en"), "## Regular prices", "## Misc"))).toEqual([]);
    expect(salvageRegular("# not ours")).toEqual([]);
    expect(salvageRegular("---\ntitle: x\n---\n## Regular prices\n")).toEqual([]);
  });
});

describe("isCatalogText", () => {
  it("is true for a note with the marker, readable or not", () => {
    const text = formatCatalog(sample(), "Penny", "en");
    expect(isCatalogText(text)).toBe(true);
    expect(isCatalogText(text.replace("offers: 2", "offers: x"))).toBe(true);
    expect(isCatalogText("# my own note about Penny")).toBe(false);
    expect(isCatalogText("---\ntitle: x\n---\n")).toBe(false);
  });
});

describe("catalogId", () => {
  it("is stable, valid for the Id column and different for different parts", () => {
    const a = catalogId("Gemüsezwiebeln 2 kg", "regular");
    expect(a).toBe(catalogId("Gemüsezwiebeln 2 kg", "regular"));
    expect(a).not.toBe(catalogId("Gemüsezwiebeln 2 kg", "earlier"));
    expect(a).toMatch(/^[A-Za-z0-9_.:-]{1,64}$/);
    expect(catalogId("%%%")).toMatch(/^[a-z0-9]+$/);
  });
});
