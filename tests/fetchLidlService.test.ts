// "Fetch prices" for Lidl's flyer over a fake vault, a fake transport and a fake PDF reader (#238, ADR 0012 "fetched prices"): the flyer is read only by a run
// with `large` (the user's tap that names the size), once per region and week, and its bytes reach nothing but the reader.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { header } from "./chains/lidlFixtures";
import { MARK, makeTimers, setup, FLYER_SLUG, STORES, TODAY } from "./fetchLidlHarness";

describe("Lidl's flyer in a run", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  beforeEach(timers.reset);
  afterAll(() => vi.unstubAllGlobals());

  it("is not touched by a run without `large` (the button 'Fetch prices', an automatic fetch): no request, no line, no note", async () => {
    const r = setup();
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi"]);
    expect(r.asked.some((u) => u.includes("leaflets") || u.includes("lidl"))).toBe(false);
    expect(r.downloads).toEqual([]);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toBeUndefined();
    await r.fetcher.run({ force: true });
    expect(r.downloads).toEqual([]);
    expect(r.asked.some((u) => u.includes("leaflets") || u.includes("lidl"))).toBe(false);
  });

  it("is read by a run with `large`, and only that store: note with offers, the flyer's id, the dropped count, progress steps", async () => {
    const r = setup();
    await r.fetcher.run({ large: true });
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl Musterstadt"]);
    expect(r.asked.some((u) => u.includes("aldi-nord"))).toBe(false);
    expect(r.downloads).toEqual([`https://assets.leaflets.schwarz/leaflets/pdfs/${FLYER_SLUG}/Aktionsprospekt.pdf`]);
    const note = parseCatalog(r.texts.get("Prices/Lidl Musterstadt.md")!);
    expect(note.ok && note.catalog.header).toMatchObject({
      chain: "lidl",
      market: "DE90001",
      region: "901",
      flyer: FLYER_SLUG,
      dropped: 0,
    });
    expect(note.ok && note.catalog.offers.length).toBe(6);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toBe("Lidl Musterstadt: 6 offers ✓");
    const steps = r.states.map((s) => s.step).filter((s, i, a) => s !== a[i - 1]);
    expect(steps).toEqual(["waiting", "offers", "flyer", "reading", "done"]);
    expect(r.states.find((s) => s.step === "flyer")?.since).toBe(TODAY.getTime());
  });

  it("reads the flyer once per region and week: a second run downloads nothing, 'fetch again' reads it anew", async () => {
    const r = setup();
    await r.fetcher.run({ large: true });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.reads).toHaveLength(1);
    const note = parseCatalog(r.texts.get("Prices/Lidl Musterstadt.md")!);
    expect(note.ok && note.catalog.offers.length).toBe(6);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toBe("Lidl Musterstadt: nothing new ✓");
    // "Read the flyer again" the same day: the file arrived today, so it is not loaded twice in a day (ADR 0012 D13, one body per file and day)
    await r.fetcher.run({ large: true, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /Lidl Musterstadt: the flyer file arrived today already/,
    );
    // on a later day (still the same week) it reads the flyer anew
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ large: true, force: true });
    expect(r.downloads).toHaveLength(2);
  });

  it("does not load a flyer again that was read and not accepted: the second tap downloads nothing, a forced one does", async () => {
    const r = setup({ pages: () => [[header()]] });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toContain(`tried: ${FLYER_SLUG}@lidl@1`);
    // first read, not accepted: the line says what happened and how to read it anew, not "page changed"
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /Lidl Musterstadt: the flyer was read, but not enough offers.*Read the flyer again/,
    );
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain("Prospekt neu laden");
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    // the skip of the second tap says so, in words that name the way out
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /Lidl Musterstadt: this week's flyer was read before.*"Read the flyer again" loads it anew/,
    );
    expect(summarizeRun(r.fetcher.state().entries!, "en")).not.toMatch(/needs an update|not everything was read/);
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ large: true, force: true });
    expect(r.downloads).toHaveLength(2);
  });

  it("loads at most one flyer per run: two stores of two regions download once, the second says it was cut", async () => {
    const two = `${STORES}\n## Lidl Neudorf\n- Chain: lidl\n- Market: DE90003 · Lidl, Hauptstr. 5, 12346 Neudorf\n- Region: 0\n`;
    const r = setup({ stores: two });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl Musterstadt", "Lidl Neudorf"]);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toContain("flyer: " + FLYER_SLUG);
    expect(r.texts.get("Prices/Lidl Neudorf.md")).toBeUndefined();
    // the second store says that its flyer follows with the next tap (not "not everything was read")
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /Lidl Neudorf: the flyer of another region was read in this run; the flyer for this store follows with the next tap/,
    );
    // the next tap reads the other region's flyer (the first one is known now)
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(2);
    expect(r.texts.get("Prices/Lidl Neudorf.md")).toContain("nat001");
  });

  it("loads one flyer for two stores of one region whose notes know different flyers", async () => {
    const two = `${STORES}\n## Lidl Neudorf\n- Chain: lidl\n- Market: DE90003 · Lidl, Hauptstr. 5, 12346 Neudorf\n- Region: 901\n`;
    const first = setup();
    await first.fetcher.run({ large: true });
    const note = first.texts.get("Prices/Lidl Musterstadt.md")!;
    const old = (slug: string) =>
      note
        .split(FLYER_SLUG)
        .join(slug)
        .replace(/^fetched: .*$/m, "fetched: 2026-11-24T09:30")
        .replace(/^week: .*$/m, "week: 2026-11-23..2026-11-28");
    const r = setup({
      stores: two,
      notes: { "Prices/Lidl Musterstadt.md": old("last-week"), "Prices/Lidl Neudorf.md": old("week-before") },
    });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toContain("flyer: " + FLYER_SLUG);
    expect(r.texts.get("Prices/Lidl Neudorf.md")).toContain("flyer: " + FLYER_SLUG);
  });

  it("never writes the PDF or its bytes: no vault or adapter call carries an ArrayBuffer, a typed array or the file's content", async () => {
    const r = setup();
    await r.fetcher.run({ large: true });
    expect(r.reads).toHaveLength(1);
    const writes = r.calls.filter((c) => /create|modify|write|append|process|rename|copy|trash|delete/i.test(c.name));
    expect(writes.length).toBeGreaterThan(0);
    const holdsBytes = (v: unknown): boolean =>
      v instanceof ArrayBuffer ||
      ArrayBuffer.isView(v) ||
      (typeof v === "string" && v.includes(String.fromCharCode(MARK).repeat(8)));
    for (const c of r.calls) expect(c.args.some(holdsBytes), c.name).toBe(false);
    expect(r.calls.some((c) => c.name.startsWith("adapter.") || /binary/i.test(c.name))).toBe(false);
    for (const text of r.texts.values()) expect(text).not.toContain(String.fromCharCode(MARK).repeat(8));
  });

  it("a cancel during the download ends the run at once and writes nothing", async () => {
    const r = setup({ hang: true });
    const run = r.fetcher.run({ large: true });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await run;
    expect(r.fetcher.state().running).toBe(false);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toBeUndefined();
    expect(r.reads).toEqual([]);
  });

  it("after a cancel the transfer still runs: the next tap starts no second download and says so", async () => {
    const r = setup({ hang: true });
    const first = r.fetcher.run({ large: true });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await first;
    await r.fetcher.run({ large: true });
    await r.fetcher.run({ large: true, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain(
      "the first download is still running, please wait",
    );
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain("Der erste Download läuft noch, bitte warten");
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toBeUndefined();
  });

  it("the first-run notice of the normal fetch does not list Lidl, whose own question names the size", () => {
    const r = setup();
    expect(r.fetcher.chainsInUse(STORES).map((c) => c.name)).toEqual(["Aldi Nord"]);
  });
});
