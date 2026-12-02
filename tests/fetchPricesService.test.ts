// "Fetch prices" over a fake vault and a fake transport (#238, ADR 0012): the run per store, what it writes, and what it does not.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    basename: string;
    extension: string;
    stat = { mtime: 1 };
    parent: { path: string };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
      this.basename = this.name.slice(0, -this.extension.length - 1);
      this.parent = { path: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "" };
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p, requestUrl: vi.fn() };
});

import { PriceFetcher } from "../src/fetchPricesService";
import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import type { Transport } from "../src/priceFetch";
import { normalWeek } from "./chains/aldiNordFixtures";
import { fakeVault } from "./vaultFake";

const STORES = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Rewe\n- Chain: rewe\n\n## Lidl\n- Place: Köln\n";
const TODAY = new Date(2026, 11, 8, 9, 30); // Tuesday, inside the week of the fixture page

function setup(files: Record<string, string> = {}, transport?: Transport, shopping = "# List\n") {
  const v = fakeVault({ "Stores.md": STORES, ...files });
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: { vault: v.vault } as never, noteLang: () => "en", lists });
  const asked: string[] = [];
  const stored: { value?: unknown } = {};
  const fetcher = new PriceFetcher({
    shoppingText: async () => shopping,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: { load: () => stored.value, save: (x) => void (stored.value = x) },
    now: () => TODAY,
    transport:
      transport ??
      (async (url) => {
        asked.push(url);
        const text = url.endsWith("/angebote.html") ? normalWeek() : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      }),
  });
  return { ...v, fetcher, asked, stored };
}

describe("a run", () => {
  it("writes the store's note, and says what it did for every store with a chain", async () => {
    const r = setup();
    await r.fetcher.run();
    const state = r.fetcher.state();
    expect(state.running).toBe(false);
    expect(state.entries?.map((e) => e.name)).toEqual(["Aldi", "Rewe"]);
    const note = r.texts.get("Prices/Aldi.md");
    expect(note).toBeTruthy();
    const read = parseCatalog(note!);
    expect(read.ok && read.catalog.offers.length).toBeGreaterThan(0);
    expect(read.ok && read.catalog.header).toMatchObject({
      chain: "aldi-nord",
      attempt: { day: "2026-12-08", result: "ok" },
    });
    expect(summarizeRun(state.entries!, "en")).toContain("Rewe: not available (prices by hand)");
    expect(summarizeRun(state.entries!, "en")).toMatch(/^Aldi: \d+ offers/);
  });
  it("a second run in the same week fetches nothing: the offers are fresh", async () => {
    const r = setup();
    await r.fetcher.run();
    const first = r.asked.length;
    await r.fetcher.run();
    expect(r.asked.length).toBe(first);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain("Aldi: nothing new ✓");
  });
  it("'fetch again' ignores freshness", async () => {
    const r = setup();
    await r.fetcher.run();
    const first = r.asked.length;
    await r.fetcher.run({ force: true });
    expect(r.asked.length).toBeGreaterThan(first);
  });
  it("a refusal is recorded in the note and shown as not available, the earlier rows stay", async () => {
    const r = setup();
    await r.fetcher.run();
    const before = parseCatalog(r.texts.get("Prices/Aldi.md")!);
    const blocked = new PriceFetcher({
      shoppingText: async () => "",
      storesText: async () => STORES,
      catalogs: new PriceCatalogs({
        app: { vault: r.vault } as never,
        noteLang: () => "en",
        lists: { settle: async () => undefined, storesPath: () => "Stores.md" },
      }),
      confirmation: { load: () => true, save: () => undefined },
      now: () => TODAY,
      transport: async () => ({ status: 403, text: "no", headers: {}, bytes: 2 }),
    });
    await blocked.run({ force: true });
    const after = parseCatalog(r.texts.get("Prices/Aldi.md")!);
    expect(after.ok && after.catalog.header.attempt?.result).toBe("blocked");
    expect(after.ok && before.ok && after.catalog.offers.length).toBe(before.ok && before.catalog.offers.length);
    expect(summarizeRun(blocked.state().entries!, "en")).toContain("Aldi refused the request");
  });
  it("does not overwrite a note of the user in the prices folder", async () => {
    const r = setup({ "Prices/Aldi.md": "my own notes" });
    await r.fetcher.run();
    expect(r.texts.get("Prices/Aldi.md")).toBe("my own notes");
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "foreign" });
    expect(r.asked).toEqual([]);
  });
  it("a store of a chain that needs a market and has none is skipped without a request", async () => {
    const r = setup({ "Stores.md": "## Penny\n- Chain: penny\n" });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "noMarket" });
    expect(r.asked).toEqual([]);
  });
  it("progress is reported per store and a second run during a run does nothing", async () => {
    const r = setup();
    const steps: string[] = [];
    r.fetcher.subscribe(() =>
      steps.push(
        r.fetcher
          .state()
          .stores.map((s) => `${s.name}:${s.step}`)
          .join(","),
      ),
    );
    const run = r.fetcher.run();
    void r.fetcher.run();
    await run;
    expect(steps.some((s) => s.includes("Aldi:offers"))).toBe(true);
    expect(steps.at(-1)).toContain("Aldi:done");
  });
  it("cancel stops the stores that are left", async () => {
    const r = setup({ "Stores.md": "## Aldi\n- Chain: aldi-nord\n\n## Aldi 2\n- Chain: aldi-nord\n" });
    r.fetcher.subscribe(() => {
      if (r.fetcher.state().stores[0]?.step === "offers") r.fetcher.cancel();
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[1]).toMatchObject({ skipped: "cancelled" });
  });
  it("no store with a chain is an empty run", async () => {
    const r = setup({ "Stores.md": "## Lidl\n- Place: Köln\n" });
    await r.fetcher.run();
    expect(r.fetcher.state().entries).toEqual([]);
  });
});

describe("first-run notice and chains in use", () => {
  it("is confirmed per device through the local store", () => {
    const r = setup();
    expect(r.fetcher.confirmed()).toBe(false);
    r.fetcher.confirm();
    expect(r.fetcher.confirmed()).toBe(true);
  });
  it("lists the hosts of the chains a run would ask, once each, not unknown ones", () => {
    const r = setup();
    expect(r.fetcher.chainsInUse(STORES)).toEqual([{ name: "Aldi Nord", hosts: ["www.aldi-nord.de"] }]);
  });
});
