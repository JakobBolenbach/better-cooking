// The size question, the budget verdict and the run refer to one and the same store (issue #238, ADR 0012 D13): with two Lidl stores in two offer regions,
// of which one is current and the other is to be read again, exactly one download happens, for the second one, with its size in the question. Through the
// real PriceFetcher with fake transports.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { barModel } from "../src/fetchBar";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { CatalogHeader } from "../src/priceCatalogHeader";
import { parseStoresNote } from "../src/storesNote";
import { header } from "./chains/lidlFixtures";
import { FLYER_SLUG, makeTimers, NATIONAL_SLUG, setup } from "./fetchLidlHarness";

const timers = makeTimers();
beforeAll(() => vi.stubGlobal("window", timers.window));
afterAll(() => vi.unstubAllGlobals());
beforeEach(timers.reset);

const TWO =
  "# Stores\n\n## Lidl A\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
const [A, B] = parseStoresNote(TWO).stores.map((s) => s.id);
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
const note = (extra: Partial<CatalogHeader>, market: string, withOffers: boolean): string =>
  formatCatalog(
    {
      header: {
        chain: "lidl",
        market,
        region: market === "DE90001" ? "901" : "902",
        sources: [],
        misses: [],
        parser: "lidl@1",
        ...extra,
      },
      offers: withOffers ? [offer] : [],
      regular: [],
    },
    "Store",
    "en",
  );
const yesterday = { day: "2026-12-01", result: "ok" as const };
// A: this week's flyer was read and its offers are in the note (current). B: its flyer was read and gave nothing (again).
const NOTES = {
  "Prices/Lidl A.md": note(
    { flyer: FLYER_SLUG, tried: `${FLYER_SLUG}@lidl@1`, week, fetched: "2026-12-01T09:00", attempt: yesterday },
    "DE90001",
    true,
  ),
  "Prices/Lidl B.md": note({ tried: `${NATIONAL_SLUG}@lidl@1`, attempt: yesterday }, "DE90002", false),
};
const sizes = (slug: string) => (slug === FLYER_SLUG ? 67_000_000 : 83_000_000);

describe("two Lidl stores in two regions: A current, B to be read again", () => {
  it("the bar's one button is about B", () => {
    const m = barModel(TWO, { [A]: NOTES["Prices/Lidl A.md"], [B]: NOTES["Prices/Lidl B.md"] }, "2026-12-02").large;
    expect(m).toMatchObject({ due: false, again: true, target: B });
  });
  it("the size is B's, with B's store and flyer; for A there is nothing to ask", async () => {
    const r = setup({ stores: TWO, notes: NOTES, flyerSize: sizes });
    await expect(r.fetcher.largeSize(B)).resolves.toEqual({
      kind: "size",
      mb: 83,
      second: false,
      store: B,
      slug: NATIONAL_SLUG,
    });
    await expect(r.fetcher.largeSize(A)).resolves.toEqual({ kind: "current" });
    expect(r.downloads).toEqual([]);
  });
  it("a forced run for B downloads exactly one file, B's flyer, and leaves A alone", async () => {
    const r = setup({ stores: TWO, notes: NOTES, flyerSize: sizes, pages: () => [[header()]] });
    await r.fetcher.run({ large: B, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain(NATIONAL_SLUG);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl B"]);
    expect(r.texts.get("Prices/Lidl A.md")).toBe(NOTES["Prices/Lidl A.md"]);
  });
  it("a run, forced or not, for A (current) downloads nothing and shows no run", async () => {
    const r = setup({ stores: TWO, notes: NOTES, flyerSize: sizes });
    await r.fetcher.run({ large: A });
    await r.fetcher.run({ large: A, force: true });
    expect(r.downloads).toEqual([]);
    expect(r.fetcher.state().entries).toBeNull();
    expect(r.texts.get("Prices/Lidl A.md")).toBe(NOTES["Prices/Lidl A.md"]);
  });
});

describe("`today` and the repeat", () => {
  it("after a transfer without a body the bar offers the one repeat, after a body it says 'today'", async () => {
    const one =
      "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
    const r = setup({
      stores: one,
      notes: { "Prices/Lidl B.md": NOTES["Prices/Lidl B.md"] },
      flyerSize: sizes,
      pages: () => [[header()]],
      download: () => Promise.reject(new Error("lost")),
    });
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ large: B, force: true });
    expect(r.downloads).toHaveLength(1);
    const text = r.texts.get("Prices/Lidl B.md") ?? "";
    expect(r.fetcher.largeBody()).toBe(false);
    expect(r.fetcher.largeRepeat()).toBe(true);
    expect(barModel(one, { [B]: text }, "2026-12-03", r.fetcher.largeBody()).large).toMatchObject({
      again: true,
      today: false,
      target: B,
    });
    // the repeat is named in the question, and a body then ends the day
    await expect(r.fetcher.largeSize(B)).resolves.toMatchObject({ kind: "size", second: true, store: B });
  });
  it("a body that gave nothing usable is today's end: no button until tomorrow", async () => {
    const one =
      "# Stores\n\n## Lidl B\n- Chain: lidl\n- Market: DE90002 · Lidl, Nebenstr. 5, 12399 Beispieldorf\n- Region: 902\n";
    const r = setup({ stores: one, flyerSize: sizes, pages: () => [[header()]] });
    await r.fetcher.run({ large: B });
    expect(r.fetcher.largeBody()).toBe(true);
    const text = r.texts.get("Prices/Lidl B.md") ?? "";
    expect(barModel(one, { [B]: text }, "2026-12-02", r.fetcher.largeBody()).large).toMatchObject({
      again: false,
      today: true,
    });
  });
});
