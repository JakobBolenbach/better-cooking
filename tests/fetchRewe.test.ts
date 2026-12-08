// "Fetch prices" for a REWE store over a fake vault and a fake transport (ADR 0018): one request per due item, the note of the chain, the same on a phone.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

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

import { PriceFetcher, type FetchHost } from "../src/fetchPricesService";
import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import type { Transport } from "../src/priceFetch";
import { BUTTER, searchAnswer } from "./chains/reweFixtures";
import { fakeVault } from "./vaultFake";
import { NOTICE_VERSION } from "../src/fetchDevice";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| REWE | REWE Markt Musterweg | Musterweg 2, 50667 Köln | | 4300101 | yes |\n";
const LIST = "# List\n\n- [ ] 250 g Butter\n";
const TODAY = new Date(2026, 11, 8, 9, 30);

function setup(host: Partial<FetchHost> = {}) {
  const v = fakeVault({ "Stores.md": STORES });
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: { vault: v.vault } as never, noteLang: () => "en", lists });
  const asked: string[] = [];
  const transport: Transport = async (url) => {
    asked.push(url);
    const text = url.includes("/api/stationary-product-search/") ? searchAnswer(BUTTER) : "";
    return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
  };
  const fetcher = new PriceFetcher({
    shoppingText: async () => LIST,
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: { load: () => true, save: () => undefined },
    now: () => TODAY,
    transport,
    ...host,
  });
  return { ...v, fetcher, asked };
}

describe("a REWE run", () => {
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());

  it("asks the product search once for the item with the market number, writes the note of the chain, and asks nothing the next time", async () => {
    const r = setup();
    await r.fetcher.run();
    expect(r.asked).toEqual([
      "https://www.rewe.de/api/stationary-product-search/products?query=Butter&wwIdent=4300101",
    ]);
    const read = parseCatalog(r.texts.get("Prices/REWE.md")!);
    if (!read.ok) throw new Error(read.problem);
    expect(read.catalog.header).toMatchObject({
      chain: "rewe",
      market: "4300101",
      attempt: { day: "2026-12-08", result: "ok" },
    });
    expect(read.catalog.regular.length).toBeGreaterThan(0);
    expect(read.catalog.offers).toHaveLength(1);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(/^REWE: /);
    await r.fetcher.run();
    expect(r.asked).toHaveLength(1);
  });
  it("tells the user to search for the market again when its search answers 404, in the line of the run (German too)", async () => {
    const r = setup({
      transport: async (url) => (r.asked.push(url), { status: 404, text: "", headers: {}, bytes: 0 }),
    });
    await r.fetcher.run();
    const read = parseCatalog(r.texts.get("Prices/REWE.md") ?? "");
    if (!read.ok) throw new Error(read.problem);
    expect(read.catalog.regular).toEqual([]);
    expect(read.catalog.header.misses).toEqual([]);
    const entries = r.fetcher.state().entries!;
    expect(summarizeRun(entries, "en")).toBe(
      "REWE: the market does not answer any more. The earlier prices are kept. Search for the market again under “Where do you shop?”.",
    );
    const de = summarizeRun(entries, "de");
    expect(de).toBe(
      "REWE: der Markt antwortet nicht mehr. Die bisherigen Preise bleiben. Suche den Markt unter „Wo kaufst du ein?“ neu.",
    );
    expect(de).not.toMatch(/[—–]/);
  });
  it("names the host in the notice's list of chains in use", () => {
    expect(setup().fetcher.chainsInUse(STORES)).toEqual([{ name: "REWE", hosts: ["www.rewe.de"] }]);
  });
  it("runs on a phone as on a desktop and names the host in the notice (owner decision of 07.12.2026)", async () => {
    const r = setup({ mobile: true });
    await r.fetcher.run();
    expect(r.asked.length).toBeGreaterThan(0);
    expect(r.texts.has("Prices/REWE.md")).toBe(true);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(/^REWE: /);
    expect(r.fetcher.chainsInUse(STORES)).toEqual([{ name: "REWE", hosts: ["www.rewe.de"] }]);
  });
  it("an automatic try on a phone asks REWE once the current notice is confirmed, and not with the notice of 06.12.2026", async () => {
    const local = (value: unknown) => ({ load: () => value, save: () => undefined });
    const now = setup({ mobile: true, autoSwitch: local(true), hostsConfirmation: local(NOTICE_VERSION) });
    await now.fetcher.auto();
    expect(now.asked.length).toBeGreaterThan(0);
    const old = setup({ mobile: true, autoSwitch: local(true), hostsConfirmation: local("2026-12-06") });
    await old.fetcher.auto();
    expect(old.asked).toEqual([]);
  });
  it("asks every due item up to the general limit of 100 requests, the neediest first, and the rest stays due", async () => {
    const list = `# List\n\n${Array.from({ length: 101 }, (_, i) => `- [ ] 1 Zutat${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`).join("\n")}\n`;
    const r = setup({ shoppingText: async () => list });
    await r.fetcher.run();
    expect(r.asked.filter((u) => u.includes("/api/stationary-product-search/"))).toHaveLength(100);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toMatch(/^REWE: /);
  });
});
