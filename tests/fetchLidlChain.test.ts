// Lidl is one chain in the normal price fetch (issue #238, #326, #676, ADR 0012 D13, D1): one representative market, so one offer region and one flyer; the
// run decides by the note (fresh, same slug, read before) and the budget of the day, and exactly one download happens for the chain. Through the real
// PriceFetcher with fake transports.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { barModel } from "../src/fetchBar";
import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { header } from "./chains/lidlFixtures";
import { FLYER_SLUG, makeTimers, NATIONAL_SLUG, setup } from "./fetchLidlHarness";

const timers = makeTimers();
beforeAll(() => vi.stubGlobal("window", timers.window));
afterAll(() => vi.unstubAllGlobals());
beforeEach(timers.reset);

// Two Lidl stops of two regions: one chain, the first stop is the representative market, so region 901 and its flyer.
const TWO =
  "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
const ONE =
  "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
const week = { from: "2026-11-30", until: "2026-12-05" };
const offer = {
  product: "Beispiel Obst a",
  brand: "",
  price: 1.99,
  amount: "1 kg",
  unitPrice: "",
  from: week.from,
  until: week.until,
  id: "o1",
};
const note = (extra: Partial<CatalogHeader>, withOffers: boolean): string =>
  formatCatalog(
    {
      header: {
        chain: "lidl",
        format: "chain",
        market: "DE90001",
        region: "901",
        sources: [],
        misses: [],
        parser: "lidl@1",
        ...extra,
      },
      offers: withOffers ? [offer] : [],
      regular: [],
    },
    "Lidl",
    "en",
  );
const yesterday = { day: "2026-12-01", result: "ok" as const };
const sizes = (slug: string) => (slug === FLYER_SLUG ? 67_000_000 : 83_000_000);
const READ_BEFORE = note({ tried: `${FLYER_SLUG}@lidl@1`, attempt: yesterday }, false);
const CURRENT = note(
  { flyer: FLYER_SLUG, tried: `${FLYER_SLUG}@lidl@1`, week, fetched: "2026-12-01T09:00", attempt: yesterday },
  true,
);
const refuse = () => Promise.resolve({ status: 403, headers: {}, data: new ArrayBuffer(0), bytes: 0 });

describe("Lidl in the bar's model (#676)", () => {
  it("is a fetchable chain like the others: no note yet is 'missing', a fresh note is nothing to fetch", () => {
    expect(barModel(TWO, {}, "2026-12-02")).toMatchObject({ fetchable: 1, withChain: 1, missing: ["Lidl"] });
    const m = barModel(TWO, { lidl: CURRENT }, "2026-12-02");
    expect(m).toMatchObject({ fetchable: 1, missing: [], staleNoWeek: false });
    expect(m.stale).toBeUndefined();
    expect("large" in m).toBe(false);
  });
  it("a note of last week shows the new week as stale", () => {
    expect(barModel(TWO, { lidl: CURRENT }, "2026-12-08").stale).toMatchObject({ week });
  });
});

describe("one Lidl chain with two stores: one region, one flyer (#326)", () => {
  it("a run downloads exactly one file, the flyer of the first stop's region, and writes the one chain note", async () => {
    const r = setup({ stores: TWO, flyerSize: sizes });
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain(FLYER_SLUG);
    expect(r.downloads[0]).not.toContain(NATIONAL_SLUG);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl"]);
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Lidl.md"]);
  });
  it("while the flyer is current a run asks nothing of the flyer hosts, and a forced one downloads nothing: the note's flyer is the one listed", async () => {
    const r = setup({ stores: TWO, notes: { "Prices/Lidl.md": CURRENT }, flyerSize: sizes });
    await r.fetcher.run();
    expect(r.asked.filter((u) => u.includes("leaflets"))).toEqual([]);
    await r.fetcher.run({ force: true });
    expect(r.downloads).toEqual([]);
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    const read = parseCatalog(text);
    expect(read.ok && read.catalog.header.flyer).toBe(FLYER_SLUG);
    expect(read.ok && read.catalog.offers).toHaveLength(1);
  });
});

describe("a flyer that was read and not accepted (#326, #676)", () => {
  it("a normal run does not download it again and says how to read it anew; a forced one does", async () => {
    const r = setup({
      stores: TWO,
      notes: { "Prices/Lidl.md": READ_BEFORE },
      flyerSize: sizes,
      pages: () => [[header()]],
    });
    await r.fetcher.run();
    expect(r.downloads).toEqual([]);
    expect(summarizeRun(r.fetcher.state().entries ?? [], "en")).toContain("Fetch again");
    expect(summarizeRun(r.fetcher.state().entries ?? [], "de")).toContain("„Erneut holen“");
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain(FLYER_SLUG);
  });
});

describe("a refusal or a body over the cap closes the day (#326)", () => {
  it("after a refusal the next run asks the file no more that day; the note carries today's attempt", async () => {
    const r = setup({ stores: ONE, flyerSize: sizes, download: refuse });
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    await r.fetcher.run();
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
    expect(summarizeRun(r.fetcher.state().entries ?? [], "en")).toMatch(/refused the download.*not asked again today/);
    const read = parseCatalog(r.texts.get("Prices/Lidl.md") ?? "");
    expect(read.ok && read.catalog.header.attempt?.day).toBe("2026-12-02");
  });
  it("a note tried yesterday and refused today: the next day is a new day for the file, a forced run reads it again", async () => {
    const r = setup({
      stores: ONE,
      notes: {
        "Prices/Lidl.md": note(
          { market: "DE90002", region: "902", tried: `${NATIONAL_SLUG}@lidl@1`, attempt: yesterday },
          false,
        ),
      },
      flyerSize: sizes,
      download: refuse,
    });
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(2);
  });
});
