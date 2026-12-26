// "Fetch prices" for Lidl's flyer over a fake vault, a fake transport and a fake PDF reader (#238, #676, ADR 0012 "fetched prices"): the flyer is read by the
// normal run like the offers of any chain, once per region and week, and its bytes reach nothing but the reader.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { header } from "./chains/lidlFixtures";
import { flyerJson, overview, WEEK1 } from "./chains/lidlFlyerFixtures";
import { MARK, makeTimers, setup, FLYER_SLUG, STORES, TODAY, WITH_ALDI } from "./fetchLidlHarness";

describe("Lidl's flyer in a run", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  beforeEach(timers.reset);
  afterAll(() => vi.unstubAllGlobals());

  it("is read by the normal run beside the other chains: both notes are written, the flyer once", async () => {
    const r = setup({ stores: WITH_ALDI });
    await r.fetcher.run();
    expect(
      r.fetcher
        .state()
        .entries?.map((e) => e.name)
        .sort(),
    ).toEqual(["Aldi Nord", "Lidl"]);
    expect(r.downloads).toEqual([`https://assets.leaflets.schwarz/leaflets/pdfs/${FLYER_SLUG}/Aktionsprospekt.pdf`]);
    expect(r.texts.get("Prices/Lidl.md")).toContain(`flyer: ${FLYER_SLUG}`);
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeDefined();
  });

  it("downloads the flyer only after the other chains are done, so that it does not slow their requests (#688)", async () => {
    let at: string[] | undefined;
    const seen: { asked?: string[] } = {};
    const download = async () => {
      at = (seen.asked ?? []).filter((u) => u.includes("aldi-nord"));
      const data = new ArrayBuffer(64);
      new Uint8Array(data).set(new TextEncoder().encode("%PDF-1.7"));
      return { status: 200, headers: { "content-type": "application/pdf" }, data, bytes: 64 };
    };
    const r = setup({ stores: WITH_ALDI, download, slow: 10 });
    seen.asked = r.asked;
    await r.fetcher.run();
    const all = r.asked.filter((u) => u.includes("aldi-nord"));
    expect(all.length).toBeGreaterThan(0);
    expect(at).toEqual(all);
  });

  it("is read by the run: note with offers, the flyer's id, the dropped count, progress steps with the size the flyer states", async () => {
    const r = setup({ flyerSize: 75_000_000 });
    const sizes: (number | undefined)[] = [];
    r.fetcher.subscribe(() => {
      const s = r.fetcher.state().stores.find((x) => x.name === "Lidl");
      if (s?.step === "flyer") sizes.push(s.mb);
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl"]);
    expect(r.asked.some((u) => u.includes("aldi-nord"))).toBe(false);
    expect(r.downloads).toEqual([`https://assets.leaflets.schwarz/leaflets/pdfs/${FLYER_SLUG}/Aktionsprospekt.pdf`]);
    expect(sizes[0]).toBe(75);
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

  it("an unchanged flyer (the note holds its slug and offers) is not downloaded: only the small overview is read", async () => {
    const first = setup();
    await first.fetcher.run();
    // a note from an earlier fetch of this very flyer that is not fresh any more (the day of its fetch is outside the week)
    const note = first.texts.get("Prices/Lidl.md")!.replace(/fetched: .*/, "fetched: 2026-11-20T09:00");
    const r = setup({ notes: { "Prices/Lidl.md": note } });
    await r.fetcher.run();
    expect(r.downloads).toEqual([]);
    expect(r.asked.filter((u) => u.includes("leaflets"))).toHaveLength(1);
    expect(r.asked[0]).toContain("/v4/overview");
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(/^Lidl: /);
  });

  it("a Lidl store that is no candidate of the plan makes no request to the flyer hosts", async () => {
    const r = setup({
      stores:
        "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n",
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord"]);
    expect(r.asked.some((u) => u.includes("leaflets") || u.includes("lidl"))).toBe(false);
    expect(r.downloads).toEqual([]);
    expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
  });

  it("reads the flyer once per region and week: a second run downloads nothing, and a forced one is held back by the day's budget", async () => {
    const r = setup();
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.reads).toHaveLength(1);
    const note = parseCatalog(r.texts.get("Prices/Lidl.md")!);
    expect(note.ok && note.catalog.offers.length).toBe(6);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toBe("Lidl: 6 offers ✓");
    // a second tap with the flyer current downloads nothing and asks nothing; a forced one reads the flyer anew, but the day's budget holds it back
    const before = r.asked.length;
    await r.fetcher.run();
    expect(r.asked).toHaveLength(before);
    await r.fetcher.run({ force: true });
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.reads).toHaveLength(1);
  });

  it("does not load a flyer again that was read and not accepted: neither the second tap nor 'Fetch again', on that day or later", async () => {
    const r = setup({ pages: () => [[header()]] });
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl.md")).toContain(`tried: ${FLYER_SLUG}@lidl@1`);
    // first read, not accepted: the line says what happened, not "page changed"
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(
      /Lidl: the flyer was read, but not enough offers.*update of Better Cooking/,
    );
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain("Update von Better Cooking");
    for (const force of [false, true]) {
      await r.fetcher.run({ force });
      expect(r.downloads).toHaveLength(1);
      expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(/this week's flyer was read before.*70 to 85 MB/);
      expect(summarizeRun(r.fetcher.state().entries!, "en")).not.toMatch(/needs an update|not everything was read/);
    }
    r.setNow(new Date(2026, 11, 3, 9, 30));
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
  });

  it("a note that says the flyer was read before: 'Fetch again' on the same day downloads nothing, another parser version does", async () => {
    const first = setup({ pages: () => [[header()]] });
    await first.fetcher.run();
    const note = first.texts.get("Prices/Lidl.md")!;
    const same = setup({ notes: { "Prices/Lidl.md": note } });
    await same.fetcher.run({ force: true });
    expect(same.downloads).toEqual([]);
    const other = setup({ notes: { "Prices/Lidl.md": note.replace("@lidl@1", "@lidl@0") } });
    await other.fetcher.run({ force: true });
    expect(other.downloads).toHaveLength(1);
  });

  it("a reader that fails (memory, worker) is no flyer read before: no `tried`, the file stays held for the automatic fetch, 'Fetch again' reads it on the next day", async () => {
    let fail = true;
    const r = setup({
      pages: () => {
        if (fail) throw new Error("out of memory");
        return [[header()]];
      },
    });
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl.md") ?? "").not.toContain("tried:");
    expect(r.held()).toHaveLength(1);
    // the same day the budget holds the file (a body arrived); the next day a tap may read it again
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
    r.setNow(new Date(2026, 11, 3, 9, 30));
    fail = false;
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(2);
    expect(r.held()).toEqual([]);
  });

  it("two stops of two regions are one chain: the first stop's flyer is downloaded once into the one note, the other region is not read (#326)", async () => {
    const two = `${STORES}\n## Lidl Neudorf\n- Chain: lidl\n- Market: DE90003 · Lidl, Hauptstr. 5, 12346 Neudorf\n- Region: 0\n`;
    const r = setup({ stores: two });
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl"]);
    expect(r.texts.get("Prices/Lidl.md")).toContain("flyer: " + FLYER_SLUG);
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Lidl.md"]);
    // the flyer is current: a second tap downloads nothing, a forced one is held back by the day's budget
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
  });
  it("a change of the representative stop to another region keeps the earlier rows and reads that region's flyer anew", async () => {
    const first = setup();
    await first.fetcher.run();
    const note = first.texts.get("Prices/Lidl.md")!;
    const moved = STORES.replace("DE90001", "DE90003").replace("Region: 901", "Region: 0");
    const r = setup({ stores: moved, notes: { "Prices/Lidl.md": note } });
    await r.fetcher.run();
    expect(r.downloads).toHaveLength(1);
    expect(r.downloads[0]).toContain("nat001");
    expect(r.texts.get("Prices/Lidl.md")).toContain(`market: "DE90003"`);
  });

  it("never writes the PDF or its bytes: no vault or adapter call carries an ArrayBuffer, a typed array or the file's content", async () => {
    const r = setup();
    await r.fetcher.run();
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
    const run = r.fetcher.run();
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await run;
    expect(r.fetcher.state().running).toBe(false);
    expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
    expect(r.reads).toEqual([]);
  });

  it("after a cancel the transfer still runs: the next tap starts no second download and says so", async () => {
    const r = setup({ hang: true });
    const first = r.fetcher.run();
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await first;
    await r.fetcher.run();
    await r.fetcher.run({ force: true });
    expect(r.downloads).toHaveLength(1);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain(
      "the first download is still running, please wait",
    );
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain("Der erste Download läuft noch, bitte warten");
    expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
  });

  it("the first-run notice of the normal fetch lists Lidl with its hosts and says that its offers are one big file", () => {
    const r = setup({ stores: WITH_ALDI });
    expect(r.fetcher.chainsInUse(WITH_ALDI).map((c) => [c.name, c.large === true])).toEqual([
      ["Aldi Nord", false],
      ["Lidl", true],
    ]);
    expect(r.fetcher.chainsInUse(WITH_ALDI)[1].hosts).toContain("assets.leaflets.schwarz");
  });

  // Aldi Nord's page is held open, so the Lidl download waits for it (#688); `release` lets it go.
  const waiting = () => {
    let release = (): void => undefined;
    const open = new Promise<void>((r) => (release = r));
    const r = setup({
      stores: WITH_ALDI,
      host: {
        transport: async (url) => {
          if (url.includes("aldi")) await open;
          const path = url.replace("https://endpoints.leaflets.schwarz", "");
          const text = path.startsWith("/v4/overview")
            ? overview(WEEK1)
            : path.startsWith("/v4/flyer")
              ? flyerJson(FLYER_SLUG)
              : "";
          return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
        },
      },
    });
    return { r, release: () => release() };
  };
  const lidlStep = (r: ReturnType<typeof setup>) => r.fetcher.state().stores.find((s) => s.id === "lidl")?.step;

  it("says that the flyer waits for the other chains, not that it is loading, until they are done (#697)", async () => {
    const { r, release } = waiting();
    const run = r.fetcher.run();
    await vi.waitFor(() => expect(lidlStep(r)).toBe("held"));
    expect(r.downloads).toEqual([]);
    release();
    await run;
    const steps = r.states.map((s) => s.step).filter((s, i, a) => s !== a[i - 1]);
    expect(steps).toEqual(["waiting", "offers", "held", "flyer", "reading", "done"]);
  });

  it.each(["cancel", "stop"] as const)(
    "%s while the flyer waits ends the run, starts no download and leaves no mark of a try (#697)",
    async (how) => {
      const { r, release } = waiting();
      const run = r.fetcher.run();
      await vi.waitFor(() => expect(lidlStep(r)).toBe("held"));
      r.fetcher[how]();
      release();
      await run;
      expect(r.fetcher.state().running).toBe(false);
      expect(r.downloads).toEqual([]);
      expect(r.tries()).toBeUndefined();
      expect(r.held()).toBeUndefined();
      expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
    },
  );
});
