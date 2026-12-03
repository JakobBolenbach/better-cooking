// "Fetch prices" for Lidl's flyer over a fake vault, a fake transport and a fake PDF reader (#238, ADR 0012 "fetched prices"): the flyer is read only by a run
// with `large` (the user's tap that names the size), once per region and week, and its bytes reach nothing but the reader.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { header } from "./chains/lidlFixtures";
import { LIDL_ID, MARK, makeTimers, setup, FLYER_SLUG, STORES, TODAY } from "./fetchLidlHarness";

describe("Lidl's flyer in a run", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  beforeEach(timers.reset);
  afterAll(() => vi.unstubAllGlobals());

  it("is not touched by a run without `large` (the button 'Fetch prices', an automatic fetch): no request, no line, no note", async () => {
    const r = setup();
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord"]);
    expect(r.asked.some((u) => u.includes("leaflets") || u.includes("lidl"))).toBe(false);
    expect(r.downloads).toEqual([]);
    expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
    await r.fetcher.run({ force: true });
    expect(r.downloads).toEqual([]);
    expect(r.asked.some((u) => u.includes("leaflets") || u.includes("lidl"))).toBe(false);
  });

  it("is read by a run with `large`, and only that store: note with offers, the flyer's id, the dropped count, progress steps", async () => {
    const r = setup();
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl"]);
    expect(r.asked.some((u) => u.includes("aldi-nord"))).toBe(false);
    expect(r.downloads).toEqual([`https://assets.leaflets.schwarz/leaflets/pdfs/${FLYER_SLUG}/Aktionsprospekt.pdf`]);
    const note = parseCatalog(r.texts.get("Prices/Lidl.md")!);
    expect(note.ok && note.catalog.header).toMatchObject({
      chain: "lidl",
      market: "DE90001",
      region: "901",
      flyer: FLYER_SLUG,
      dropped: 0,
    });
    expect(note.ok && note.catalog.offers.length).toBe(6);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toBe("Lidl: 6 offers ✓");
    const steps = r.states.map((s) => s.step).filter((s, i, a) => s !== a[i - 1]);
    expect(steps).toEqual(["waiting", "offers", "flyer", "reading", "done"]);
    expect(r.states.find((s) => s.step === "flyer")?.since).toBe(TODAY.getTime());
  });

  it("reads the flyer once per region and week: a second run, forced or not, downloads nothing for a store that is current", async () => {
    const r = setup();
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(r.reads).toHaveLength(1);
    const note = parseCatalog(r.texts.get("Prices/Lidl.md")!);
    expect(note.ok && note.catalog.offers.length).toBe(6);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toBe("Lidl: 6 offers ✓");
    // a store whose flyer is current is never fetched: not by a second tap, not by a forced one, not on a later day of the week
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID, force: true });
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.reads).toHaveLength(1);
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "current" });
  });

  it("does not load a flyer again that was read and not accepted: the second tap downloads nothing, a forced one does", async () => {
    const r = setup({ pages: () => [[header()]] });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl.md")).toContain(`tried: ${FLYER_SLUG}@lidl@1`);
    // first read, not accepted: the line says what happened and how to read it anew, not "page changed"
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /Lidl: the flyer was read, but not enough offers.*Read the flyer again/,
    );
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain("Prospekt neu laden");
    const before = r.asked.length;
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    // the day is closed by the body: the second tap makes no request (no read of the overview either) and says so
    expect(r.asked).toHaveLength(before);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /flyer file arrived today already.*not downloaded again today/,
    );
    expect(summarizeRun(r.fetcher.state().entries!, "en")).not.toMatch(/needs an update|not everything was read/);
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(2);
  });

  it("two stops of two regions are one chain: the first stop's flyer is downloaded once into the one note, the other region is not read (#326)", async () => {
    const two = `${STORES}\n## Lidl Neudorf\n- Chain: lidl\n- Market: DE90003 · Lidl, Hauptstr. 5, 12346 Neudorf\n- Region: 0\n`;
    const r = setup({ stores: two });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl"]);
    expect(r.texts.get("Prices/Lidl.md")).toContain("flyer: " + FLYER_SLUG);
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Lidl.md"]);
    // the flyer is current: a second tap, forced or not, downloads nothing
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(1);
  });
  it("a change of the representative stop to another region keeps the earlier rows and reads that region's flyer anew", async () => {
    const first = setup();
    await first.fetcher.run({ large: LIDL_ID });
    const note = first.texts.get("Prices/Lidl.md")!;
    const moved = STORES.replace("DE90001", "DE90003").replace("Region: 901", "Region: 0");
    const r = setup({ stores: moved, notes: { "Prices/Lidl.md": note } });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain("nat001");
    expect(r.texts.get("Prices/Lidl.md")).toContain(`market: "DE90003"`);
  });

  it("never writes the PDF or its bytes: no vault or adapter call carries an ArrayBuffer, a typed array or the file's content", async () => {
    const r = setup();
    await r.fetcher.run({ large: LIDL_ID });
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
    const run = r.fetcher.run({ large: LIDL_ID });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await run;
    expect(r.fetcher.state().running).toBe(false);
    expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
    expect(r.reads).toEqual([]);
  });

  it("after a cancel the transfer still runs: the next tap starts no second download and says so", async () => {
    const r = setup({ hang: true });
    const first = r.fetcher.run({ large: LIDL_ID });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await first;
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain(
      "the first download is still running, please wait",
    );
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain("Der erste Download läuft noch, bitte warten");
    expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
  });

  it("the first-run notice of the normal fetch does not list Lidl, whose own question names the size", () => {
    const r = setup();
    expect(r.fetcher.chainsInUse(STORES).map((c) => c.name)).toEqual(["Aldi Nord"]);
  });
});
