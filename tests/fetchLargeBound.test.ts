// The size question, the budget verdict and the run refer to one and the same chain (issue #238, ADR 0012 D13, D1, #326): Lidl is one chain with one
// representative market, so one offer region and one flyer; the question, the budget and the run are about that one flyer, and exactly one download
// happens for it. Through the real PriceFetcher with fake transports.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { barModel } from "../src/fetchBar";
import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { header } from "./chains/lidlFixtures";
import { FLYER_SLUG, LIDL_ID, makeTimers, NATIONAL_SLUG, setup } from "./fetchLidlHarness";
import type { BinaryResponse } from "../src/chains/types";

const timers = makeTimers();
beforeAll(() => vi.stubGlobal("window", timers.window));
afterAll(() => vi.unstubAllGlobals());
beforeEach(timers.reset);

// Two Lidl stops of two regions: one chain, the first stop is the representative market, so region 901 and its flyer.
const TWO =
  "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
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

describe("one Lidl chain with two stores: one region, one flyer (#326)", () => {
  it("the bar's one button is about the chain; its question names the chain once", () => {
    const m = barModel(TWO, { lidl: READ_BEFORE }, "2026-12-02").large;
    expect(m).toMatchObject({ names: ["Lidl"], due: false, again: true, target: LIDL_ID });
  });
  it("the size is the flyer's of the first stop's region, with the chain and the flyer's slug; nothing is downloaded", async () => {
    const r = setup({ stores: TWO, notes: { "Prices/Lidl.md": READ_BEFORE }, flyerSize: sizes });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({
      kind: "size",
      mb: 67,
      second: false,
      store: LIDL_ID,
      slug: FLYER_SLUG,
    });
    expect(r.downloads).toEqual([]);
  });
  it("a forced run downloads exactly one file, the flyer of that region, and writes the one chain note", async () => {
    const r = setup({
      stores: TWO,
      notes: { "Prices/Lidl.md": READ_BEFORE },
      flyerSize: sizes,
      pages: () => [[header()]],
    });
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain(FLYER_SLUG);
    expect(r.downloads[0]).not.toContain(NATIONAL_SLUG);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl"]);
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Lidl.md"]);
  });
  it("a run, forced or not, for the chain while its flyer is current downloads nothing and shows no run", async () => {
    const r = setup({ stores: TWO, notes: { "Prices/Lidl.md": CURRENT }, flyerSize: sizes });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "current" });
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toEqual([]);
    expect(r.fetcher.state().entries).toBeNull();
    expect(r.texts.get("Prices/Lidl.md")).toBe(CURRENT);
  });
  it("a chain that is not a big-download one has nothing to name", async () => {
    const r = setup({ stores: TWO, flyerSize: sizes });
    await expect(r.fetcher.largeSize("aldi-nord")).resolves.toEqual({ kind: "none" });
  });
});

describe("the run is bound to the flyer the question named (#326)", () => {
  const stale = () => Promise.resolve<BinaryResponse>({ status: 200, headers: {}, data: new ArrayBuffer(1), bytes: 1 });
  it("a run for a flyer that is not the listed one downloads nothing, writes nothing and says why", async () => {
    const r = setup({ stores: TWO, notes: { "Prices/Lidl.md": READ_BEFORE }, flyerSize: sizes, download: stale });
    await r.fetcher.run({ large: LIDL_ID, force: true, flyer: "aktionsprospekt-23-11-2026-28-11-2026-reg901" });
    expect(r.downloads).toEqual([]);
    expect(r.fetcher.state().entries?.[0]?.flyer).toBe("flyerChanged");
    for (const lang of ["de", "en"] as const) {
      const line = summarizeRun(r.fetcher.state().entries ?? [], lang);
      expect(line).not.toMatch(/Lidl: Lidl/);
      expect(line).not.toMatch(/Lidl-Prospekt holen|Fetch the Lidl flyer/);
    }
    expect(r.texts.get("Prices/Lidl.md")).toBe(READ_BEFORE);
  });
  it("a run for the flyer the question named downloads it", async () => {
    const r = setup({
      stores: TWO,
      notes: { "Prices/Lidl.md": READ_BEFORE },
      flyerSize: sizes,
      pages: () => [[header()]],
    });
    await r.fetcher.run({ large: LIDL_ID, force: true, flyer: FLYER_SLUG });
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain(FLYER_SLUG);
  });
});

describe("a refusal or a body over the cap closes the day (#326)", () => {
  const one =
    "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
  it("after a refusal the bar shows 'today' and no button, so no tap reads small documents again", async () => {
    const r = setup({
      stores: one,
      flyerSize: sizes,
      download: () => Promise.resolve({ status: 403, headers: {}, data: new ArrayBuffer(0), bytes: 0 }),
    });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    expect(r.fetcher.largeClosed()).toBe(true);
    expect(barModel(one, { lidl: text }, "2026-12-02", r.fetcher.largeClosed()).large).toMatchObject({
      again: false,
      today: true,
    });
  });
});

describe("an open question on a closed day (#326)", () => {
  const one =
    "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
  it("a size question and a run answered yes after a refusal make no request at all", async () => {
    const r = setup({
      stores: one,
      flyerSize: sizes,
      download: () => Promise.resolve({ status: 403, headers: {}, data: new ArrayBuffer(0), bytes: 0 }),
    });
    await r.fetcher.run({ large: LIDL_ID });
    const before = r.asked.length;
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "spent", why: "refused" });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.asked).toHaveLength(before);
    expect(r.downloads).toHaveLength(1);
  });
});

describe("a refusal after an earlier try (#326)", () => {
  const one =
    "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
  it("a note tried yesterday and refused today is 'today', not 'again'", async () => {
    const r = setup({
      stores: one,
      notes: {
        "Prices/Lidl.md": note(
          { market: "DE90002", region: "902", tried: `${NATIONAL_SLUG}@lidl@1`, attempt: yesterday },
          false,
        ),
      },
      flyerSize: sizes,
      download: () => Promise.resolve({ status: 403, headers: {}, data: new ArrayBuffer(0), bytes: 0 }),
    });
    await r.fetcher.run({ large: LIDL_ID, force: true });
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    const read = parseCatalog(text);
    expect(read.ok && read.catalog.header.attempt?.day).toBe("2026-12-02");
    expect(barModel(one, { lidl: text }, "2026-12-02", r.fetcher.largeClosed()).large).toMatchObject({
      again: false,
      today: true,
    });
  });
});

describe("`today` and the repeat", () => {
  const one =
    "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
  it("after a transfer without a body the bar offers the one repeat, after a body it says 'today'", async () => {
    const r = setup({
      stores: one,
      notes: {
        "Prices/Lidl.md": note(
          { market: "DE90002", region: "902", tried: `${NATIONAL_SLUG}@lidl@1`, attempt: yesterday },
          false,
        ),
      },
      flyerSize: sizes,
      pages: () => [[header()]],
      download: () => Promise.reject(new Error("lost")),
    });
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(1);
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    // the precondition of the claim: the note carries today's attempt, so only the day's record tells 'again' from 'today'
    const read = parseCatalog(text);
    expect(read.ok && read.catalog.header.attempt?.day).toBe("2026-12-03");
    expect(r.fetcher.largeClosed()).toBe(false);
    expect(r.repeat()).toBe(true);
    expect(barModel(one, { lidl: text }, "2026-12-03", r.fetcher.largeClosed()).large).toMatchObject({
      again: true,
      today: false,
      target: LIDL_ID,
    });
    // the repeat is named in the question, and a body then ends the day
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toMatchObject({ kind: "size", second: true, store: LIDL_ID });
  });
  it("a body that gave nothing usable is today's end: no button until tomorrow", async () => {
    const r = setup({ stores: one, flyerSize: sizes, pages: () => [[header()]] });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.fetcher.largeClosed()).toBe(true);
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    expect(barModel(one, { lidl: text }, "2026-12-02", r.fetcher.largeClosed()).large).toMatchObject({
      again: false,
      today: true,
    });
  });
});
