// "Fetch prices" over a fake vault and a fake transport (#238, ADR 0012, #327): the run per chain, what it writes, and what it does not.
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

import { RegionConfirmations } from "../src/regionConfirmed";
import { PriceFetcher, type FetchHost } from "../src/fetchPricesService";
import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog, type FetchResult } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { PriceCatalogs } from "../src/priceCatalogService";
import type { Transport } from "../src/priceFetch";
import type { ChainSource } from "../src/chains/types";
import { StoreFinder } from "../src/findStoresService";
import { recordSearch } from "../src/searchState";
import { RequestGate } from "../src/requestGate";
import { marketList } from "./chains/pennyFixtures";
import { normalWeek, productPage, sitemap } from "./chains/aldiNordFixtures";
import { fakeVault } from "./vaultFake";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n| Netto | Netto | | | | yes |\n\n\n## Lidl\n- Place: Köln\n";
const TODAY = new Date(2026, 11, 8, 9, 30); // Tuesday, inside the week of the fixture page

function setup(
  files: Record<string, string> = {},
  transport?: Transport,
  shopping = "# List\n",
  host: Partial<FetchHost> = {},
) {
  const v = fakeVault({ "Stores.md": STORES, ...files });
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: { vault: v.vault } as never, noteLang: () => "en", lists });
  const asked: string[] = [];
  const stored: { value?: unknown } = {};
  const fetcher = new PriceFetcher({
    shoppingText: async () => shopping,
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: { load: () => stored.value, save: (x) => void (stored.value = x) },
    now: () => TODAY,
    ...host,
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
  // Two runs of one test share the pause per host (the plugin's gate): the pause is the device's timer, here it fires at once.
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());
  it("writes the chain's note, and says what it did for every chain in use", async () => {
    const r = setup();
    await r.fetcher.run();
    const state = r.fetcher.state();
    expect(state.running).toBe(false);
    expect(state.entries?.map((e) => e.name)).toEqual(["Aldi Nord", "Netto"]);
    const note = r.texts.get("Prices/Aldi Nord.md");
    expect(note).toBeTruthy();
    const read = parseCatalog(note!);
    expect(read.ok && read.catalog.offers.length).toBeGreaterThan(0);
    expect(read.ok && read.catalog.header).toMatchObject({
      chain: "aldi-nord",
      format: "chain",
      attempt: { day: "2026-12-08", result: "ok" },
    });
    expect(summarizeRun(state.entries!, "en")).toContain("Netto: not available (prices by hand)");
    // The chain that could not be fetched comes first, the fine one after it (#704).
    expect(summarizeRun(state.entries!, "en")).toMatch(/\nAldi Nord: \d+ offers/);
  });
  it("a second run in the same week fetches nothing: the offers are fresh", async () => {
    const r = setup();
    await r.fetcher.run();
    const first = r.asked.length;
    await r.fetcher.run();
    expect(r.asked.length).toBe(first);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain("Aldi Nord: nothing due");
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
    const before = parseCatalog(r.texts.get("Prices/Aldi Nord.md")!);
    const blocked = new PriceFetcher({
      shoppingText: async () => "",
      enabled: () => true,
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
    const after = parseCatalog(r.texts.get("Prices/Aldi Nord.md")!);
    expect(after.ok && after.catalog.header.attempt?.result).toBe("blocked");
    expect(after.ok && before.ok && after.catalog.offers.length).toBe(before.ok && before.catalog.offers.length);
    expect(summarizeRun(blocked.state().entries!, "en")).toContain("Aldi Nord refused the request");
  });
  it("does not overwrite a note of the user in the prices folder", async () => {
    const r = setup({ "Prices/Aldi Nord.md": "my own notes" });
    await r.fetcher.run();
    expect(r.texts.get("Prices/Aldi Nord.md")).toBe("my own notes");
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "foreign" });
    expect(r.asked).toEqual([]);
  });
  it("a chain that needs a market and has no stop with its own market id is skipped without a request", async () => {
    const r = setup({
      "Stores.md":
        "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny | | | | yes |\n",
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "noMarket" });
    expect(r.asked).toEqual([]);
  });
  it("progress is reported per chain", async () => {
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
    await r.fetcher.run();
    expect(steps.some((s) => s.includes("Aldi Nord:offers"))).toBe(true);
    expect(steps.at(-1)).toContain("Aldi Nord:done");
  });
  it("a double tap starts one run: the second asks for nothing (the lock is set before anything is awaited)", async () => {
    const asked: string[] = [];
    const slow: Transport = async (url) => {
      asked.push(url);
      await new Promise((resolve) => setTimeout(resolve, 5));
      const text = url.endsWith("/angebote.html") ? normalWeek() : "";
      return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
    };
    const r = setup({}, slow);
    const first = r.fetcher.run();
    const second = r.fetcher.run();
    await Promise.all([first, second]);
    expect(asked.filter((u) => u.endsWith("/angebote.html"))).toHaveLength(1);
    // the lock is open again after the run
    await r.fetcher.run({ force: true });
    expect(asked.filter((u) => u.endsWith("/angebote.html"))).toHaveLength(2);
  });
  it("two stores of a chain without a market are one chain: the offers are read once, one note, one line", async () => {
    const r = setup({
      "Stores.md":
        "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi 2 | | | | yes |\n",
    });
    await r.fetcher.run();
    expect(r.asked.filter((u) => u.endsWith("/angebote.html"))).toHaveLength(1);
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeTruthy();
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Aldi Nord.md"]);
    expect(r.fetcher.state().entries).toHaveLength(1);
  });
  it("a device that never fetched Aldi Süd fetches it when its search failed: a chain without a market is a target without a stop", async () => {
    const stores =
      "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | x | 50.95000, 6.96000 | | auto |\n";
    const record = recordSearch(
      undefined,
      { lat: 50.94, lng: 6.96 },
      15,
      [{ id: "aldi-sued", status: "none", incomplete: true }],
      "2026-12-08",
    );
    const asked: string[] = [];
    const r = setup(
      { "Stores.md": stores },
      async (url) => {
        asked.push(url);
        return { status: 404, text: "", headers: {}, bytes: 0 };
      },
      "# List\n",
      { searchRecord: () => record },
    );
    expect(r.fetcher.chainsInUse(stores).map((c) => c.name)).toEqual(["Aldi Nord", "Aldi Süd"]);
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord", "Aldi Süd"]);
    expect(asked.some((u) => u.includes("aldi-sued.de"))).toBe(true);
  });
  describe("Aldi Süd's regular prices send the list's product paths: only for a chain the user shops at", () => {
    const front =
      "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n";
    const head = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
    const record = recordSearch(
      undefined,
      { lat: 50.94, lng: 6.96 },
      15,
      [{ id: "aldi-sued", status: "none", incomplete: true }],
      "2026-12-08",
    );
    const list = "# List\n\n- [ ] 250 g Butter\n";
    // A note whose offers are fresh: only the regular part is due.
    const fresh = formatCatalog(
      {
        header: {
          chain: "aldi-sued",
          format: "chain",
          fetched: "2026-12-08T08:00",
          week: { from: "2026-12-07", until: "2026-12-13" },
          attempt: { day: "2026-12-08", result: "ok" },
          sources: [],
          misses: [],
        },
        offers: [
          {
            product: "Probe-Quark",
            brand: "",
            price: 1.29,
            amount: "",
            unitPrice: "",
            from: "2026-12-07",
            until: "2026-12-13",
            id: "o1",
          },
        ],
        regular: [],
      },
      "Aldi Süd",
      "en",
    );
    const run = async (rows: string) => {
      const asked: string[] = [];
      const r = setup(
        { "Stores.md": `${front}${head}${rows}`, "Prices/Aldi Süd.md": fresh },
        async (url) => {
          asked.push(url);
          return { status: 404, text: "", headers: {}, bytes: 0 };
        },
        list,
        { searchRecord: () => record },
      );
      await r.fetcher.run();
      return asked.filter((u) => u.includes("www.aldi-sued.de"));
    };
    it("a failed search alone (no stop of Aldi Süd) asks the product host for nothing", async () => {
      expect(await run("| Aldi Nord | Aldi | x | 50.95000, 6.96000 | | auto |\n")).toEqual([]);
    });
    it("a stop the user set to yes does ask it (sitemap first)", async () => {
      const asked = await run("| Aldi Süd | Aldi Süd | x | 50.95000, 6.96000 | | yes |\n");
      expect(asked[0]).toMatch(/sitemap_products\.xml$/);
    });
  });
  it("the notice names Aldi Süd with a note of its own and no search answer, as the run asks it (second device)", async () => {
    const stores =
      "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | x | 50.95000, 6.96000 | | auto |\n";
    const note = formatCatalog(
      {
        header: {
          chain: "aldi-sued",
          format: "chain",
          fetched: "2026-12-01T09:00",
          attempt: { day: "2026-12-01", result: "ok" },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [],
      },
      "Aldi Süd",
      "en",
    );
    const asked: string[] = [];
    const r = setup({ "Stores.md": stores, "Prices/Aldi Süd.md": note }, async (url) => {
      asked.push(url);
      return { status: 404, text: "", headers: {}, bytes: 0 };
    });
    expect(r.fetcher.chainsInUse(stores).map((c) => c.name)).toEqual(["Aldi Nord"]);
    const named = r.fetcher.chainsInUse(stores, { "aldi-sued": note });
    expect(named.map((c) => c.name)).toEqual(["Aldi Nord", "Aldi Süd"]);
    expect(named[1].hosts.length).toBeGreaterThan(0);
    await r.fetcher.run();
    expect(asked.some((u) => u.includes("aldi-sued.de"))).toBe(true);
  });
  it("without a failed search of Aldi Süd it is not fetched", async () => {
    const stores =
      "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | x | 50.95000, 6.96000 | | auto |\n";
    const r = setup({ "Stores.md": stores });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord"]);
  });
  it("two Kaufland stops are one chain and one market: after a refusal one request, one line", async () => {
    const stores =
      "## Kaufland A\n- Chain: kaufland\n- Market: DE1430 · A\n\n## Kaufland B\n- Chain: kaufland\n- Market: DE1431 · B\n";
    const asked: string[] = [];
    const r = setup({ "Stores.md": stores }, async (url) => {
      asked.push(url);
      return { status: 403, text: "no", headers: {}, bytes: 2 };
    });
    await r.fetcher.run();
    expect(asked).toHaveLength(1);
    const lines = r.fetcher.state().entries!;
    expect(lines.map((e) => e.outcome.status)).toEqual(["blocked"]);
  });
  it("stop (the plugin unloads) ends a run and writes nothing more", async () => {
    const r = setup({
      "Stores.md":
        "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n| Aldi Süd | Aldi Süd | | | | yes |\n",
    });
    r.fetcher.subscribe(() => {
      if (r.fetcher.state().stores[0]?.step === "offers") r.fetcher.stop();
    });
    await r.fetcher.run();
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeUndefined();
    expect(r.texts.get("Prices/Aldi Süd.md")).toBeUndefined();
    expect(r.fetcher.state().entries?.[1]).toMatchObject({ skipped: "cancelled" });
  });
  it("cancel stops the chains that are left", async () => {
    const r = setup({
      "Stores.md":
        "## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n| Aldi Süd | Aldi Süd | | | | yes |\n",
    });
    r.fetcher.subscribe(() => {
      if (r.fetcher.state().stores[0]?.step === "offers") r.fetcher.cancel();
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[1]).toMatchObject({ skipped: "cancelled" });
  });
  it("no chain in use is an empty run", async () => {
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

describe("the region of a Penny store comes from the market list", () => {
  const LIST = marketList([{ id: "100001", street: "Weg 1", zip: "50667", city: "Köln", region: "12A-03-45" }]);
  const PENNY = (region: string, market = "100001") =>
    `# Stores\n\n## Penny\n- Chain: penny\n- Market: ${market} · Penny, Weg 1, 50667 Köln\n- Region: ${region}\n`;
  const answer =
    (asked: string[]): Transport =>
    async (url) => {
      asked.push(url);
      const text = url.endsWith("/.rest/market") ? LIST : "";
      return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
    };

  // The pause of one second between two requests to a host is the device's timer: here it fires at once.
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());

  it("looks an unverified region up first, uses the list's and writes it back to the Stores note", async () => {
    const asked: string[] = [];
    const r = setup({ "Stores.md": PENNY("00X-00-00") }, answer(asked), "# List\n");
    await r.fetcher.run();
    expect(asked[0]).toContain("/.rest/market");
    expect(asked.some((u) => u.includes("00X-00-00"))).toBe(false);
    expect(asked.some((u) => u.includes("/angebote/2026-50/12A-03-45"))).toBe(true);
    // the region is kept in the chain's note, not in the Stores note
    expect(r.texts.get("Stores.md")).toBe(PENNY("00X-00-00"));
    expect(parseCatalog(r.texts.get("Prices/Penny.md") ?? "")).toMatchObject({
      ok: true,
      catalog: { header: { chain: "penny", format: "chain", market: "100001", region: "12A-03-45" } },
    });
  });
  it("does not fetch a store that is not in the market list (market not found), and asks no offers page for it", async () => {
    const asked: string[] = [];
    const r = setup({ "Stores.md": PENNY("12A-03-45", "555555") }, answer(asked));
    await r.fetcher.run();
    expect(asked).toHaveLength(1);
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "marketGone" });
  });
  it("a refusal of the list is recorded like a refused fetch, without rows", async () => {
    const r = setup({ "Stores.md": PENNY("12A-03-45") }, async () => ({
      status: 403,
      text: "",
      headers: {},
      bytes: 0,
    }));
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[0].outcome.status).toBe("blocked");
    const note = [...r.texts].find(([k]) => k.startsWith("Prices/"))?.[1] ?? "";
    expect(note).toContain("blocked");
  });
  it("a region that a fetch worked for is trusted: the list is not read again", async () => {
    const asked: string[] = [];
    const note = HEAD("12A-03-45", "2026-12-07T10:00", "2026-12-07", "2026-12-13");
    const r = setup({ "Stores.md": PENNY("12A-03-45"), "Prices/Penny.md": note }, answer(asked));
    // "Fetch again" makes the offers due, so that only the trust in the region keeps the list from being read.
    await r.fetcher.run({ force: true });
    expect(asked.some((u) => u.endsWith("/.rest/market"))).toBe(false);
    expect(asked.some((u) => u.includes("/angebote/2026-50/12A-03-45"))).toBe(true);
  });
  it("a region of a failed fetch is not trusted: the list is read", async () => {
    const asked: string[] = [];
    const note = HEAD("12A-03-45", "2026-12-07T10:00", "2026-12-07", "2026-12-13", "offline");
    const r = setup({ "Stores.md": PENNY("12A-03-45"), "Prices/Penny.md": note }, answer(asked));
    await r.fetcher.run({ force: true });
    expect(asked.some((u) => u.endsWith("/.rest/market"))).toBe(true);
  });
  const HEAD = (region: string, fetched: string, from: string, until: string, attempt: FetchResult = "ok") =>
    formatCatalog(
      {
        header: {
          chain: "penny",
          format: "chain",
          market: "100001",
          region,
          fetched,
          week: { from, until },
          attempt: { day: fetched.slice(0, 10), result: attempt },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [],
      },
      "Penny",
      "en",
    );
  const MOVING =
    "# Stores\n\n## Penny\n- Chain: penny\n- Market: 100001 · Penny, Weg 1, 50667 Köln\n- Region: 12A-02-45\n- Next region: 12A-03-45\n";
  const hits = (asked: string[]) => asked.filter((u) => u.endsWith("/.rest/market")).length;

  it("a market that moved to its next region at the week change: the list is read and the new region used", async () => {
    const asked: string[] = [];
    const note = HEAD("12A-02-45", "2026-11-30T10:00", "2026-11-30", "2026-12-06");
    const r = setup({ "Stores.md": MOVING, "Prices/Penny.md": note }, answer(asked), "# List\n");
    await r.fetcher.run();
    expect(hits(asked)).toBe(1);
    expect(asked.some((u) => u.includes("/angebote/2026-50/12A-03-45"))).toBe(true);
    expect(asked.some((u) => u.includes("/angebote/2026-50/12A-02-45"))).toBe(false);
    expect(parseCatalog(r.texts.get("Prices/Penny.md") ?? "")).toMatchObject({
      ok: true,
      catalog: { header: { region: "12A-03-45" } },
    });
  });
  it("a fetch of this week with a next region stays trusted when it is fetched again", async () => {
    const asked: string[] = [];
    const note = HEAD("12A-02-45", "2026-12-07T10:00", "2026-12-07", "2026-12-13");
    const r = setup({ "Stores.md": MOVING, "Prices/Penny.md": note }, answer(asked));
    await r.fetcher.run({ force: true });
    expect(hits(asked)).toBe(0);
    expect(asked.some((u) => u.includes("/angebote/2026-50/12A-02-45"))).toBe(true);
  });
  it("a store with nothing due asks for nothing, not even the market list", async () => {
    const asked: string[] = [];
    const note = HEAD("12A-03-45", "2026-12-07T10:00", "2026-12-07", "2026-12-13", "blocked");
    const r = setup({ "Stores.md": PENNY("12A-03-45"), "Prices/Penny.md": note }, answer(asked));
    await r.fetcher.run();
    expect(asked).toEqual([]);
  });
  it("a market a search just read is not looked up again before its first fetch", async () => {
    const asked: string[] = [];
    const confirmedRegions = new RegionConfirmations();
    confirmedRegions.mark(
      { chain: "penny", id: "100001", label: "Penny, Weg 1, 50667 Köln", region: "12A-03-45" },
      "2026-12-08",
    );
    const r = setup({ "Stores.md": PENNY("12A-03-45") }, answer(asked), "# List\n", { confirmedRegions });
    await r.fetcher.run();
    expect(hits(asked)).toBe(0);
    expect(asked.some((u) => u.includes("/angebote/2026-50/12A-03-45"))).toBe(true);
  });
  it("a run that read the list remembers the region, also when the offers failed: the next tap does not read it again", async () => {
    const asked: string[] = [];
    const down: Transport = async (url) => {
      asked.push(url);
      if (url.endsWith("/.rest/market")) return { status: 200, text: LIST, headers: {}, bytes: LIST.length };
      return { status: 500, text: "", headers: {}, bytes: 0 };
    };
    const confirmedRegions = new RegionConfirmations();
    const r = setup({ "Stores.md": PENNY("12A-03-45") }, down, "# List\n", { confirmedRegions });
    await r.fetcher.run();
    expect(hits(asked)).toBe(1);
    expect(r.fetcher.state().entries?.[0].outcome.status).toBe("offline");
    await r.fetcher.run();
    await r.fetcher.run({ force: true });
    expect(hits(asked)).toBe(1);
    expect(asked.filter((u) => u.includes("/angebote/")).length).toBeGreaterThan(1);
  });
  it("a market that is not in the list any more is listed as unlisted in the chain note, says so, and the list is not read on every tap", async () => {
    const asked: string[] = [];
    const confirmedRegions = new RegionConfirmations();
    const r = setup({ "Stores.md": PENNY("12A-03-45", "555555") }, answer(asked), "# List\n", { confirmedRegions });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ name: "Penny", skipped: "marketGone" });
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain("its markets are no longer listed, skipped");
    expect(summarizeRun(r.fetcher.state().entries!, "de")).toContain(
      "die Märkte sind nicht mehr gelistet, übersprungen",
    );
    expect(summarizeRun(r.fetcher.state().entries!, "en")).not.toContain("Find stores");
    const note = parseCatalog([...r.texts].find(([k]) => k.startsWith("Prices/"))?.[1] ?? "");
    expect(note.ok && note.catalog.header.attempt).toEqual({ day: "2026-12-08", result: "unlisted" });
    expect(note.ok && note.catalog.header.unlisted).toEqual([{ id: "555555", day: "2026-12-08" }]);
    await r.fetcher.run();
    expect(hits(asked)).toBe(1);
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "marketGone" });
    // only "Fetch again" reads the list again
    await r.fetcher.run({ force: true });
    expect(hits(asked)).toBe(2);
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "marketGone" });
    // a search that finds the market again clears it
    confirmedRegions.mark(
      { chain: "penny", id: "555555", label: "Penny, Weg 1, 50667 Köln", region: "12A-03-45" },
      "2026-12-08",
    );
    expect(
      confirmedRegions.isGone({ chain: "penny", id: "555555", label: "x", region: "12A-03-45" }, "2026-12-08"),
    ).toBe(false);
  });
  it("two Penny stops are one chain: the market list is read once and one market is fetched", async () => {
    const asked: string[] = [];
    const two =
      PENNY("00X-00-00") +
      "\n## Penny Zwei\n- Chain: penny\n- Market: 100002 · Penny, Weg 2, 50667 Köln\n- Region: 00X-00-00\n";
    const both = marketList([
      { id: "100001", street: "Weg 1", zip: "50667", city: "Köln", region: "12A-03-45" },
      { id: "100002", street: "Weg 2", zip: "50667", city: "Köln", region: "12A-03-45" },
    ]);
    const transport: Transport = async (url) => {
      asked.push(url);
      const text = url.endsWith("/.rest/market") ? both : "";
      return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
    };
    const r = setup({ "Stores.md": two }, transport);
    await r.fetcher.run();
    expect(hits(asked)).toBe(1);
    expect(r.fetcher.state().entries).toHaveLength(1);
    expect(parseCatalog(r.texts.get("Prices/Penny.md") ?? "")).toMatchObject({
      ok: true,
      catalog: { header: { market: "100001" } },
    });
  });
  it("the first market is gone: the next stop is fetched in the same run, the gone one is listed and is not returned to for 7 days", async () => {
    const asked: string[] = [];
    const both =
      PENNY("00X-00-00", "555555") + "\n## Penny Zwei\n- Chain: penny\n- Market: 100001 · Penny, Weg 1, 50667 Köln\n";
    const r = setup({ "Stores.md": both }, answer(asked));
    await r.fetcher.run();
    expect(hits(asked)).toBe(1);
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ name: "Penny" });
    expect(r.fetcher.state().entries?.[0].skipped).toBeUndefined();
    const note = parseCatalog(r.texts.get("Prices/Penny.md") ?? "");
    expect(note.ok && note.catalog.header).toMatchObject({
      market: "100001",
      region: "12A-03-45",
      unlisted: [{ id: "555555", day: "2026-12-08" }],
    });
    await r.fetcher.run({ force: false });
    const again = parseCatalog(r.texts.get("Prices/Penny.md") ?? "");
    expect(again.ok && again.catalog.header.market).toBe("100001");
  });
  it("a stop with a hand: id is no market: the nearest stop with the chain's own id is fetched, the list is not asked for the hand: id", async () => {
    const asked: string[] = [];
    const table =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n" +
      "| Penny | Penny Nah | x | 50.94000, 6.96000 | hand:0123abcd | yes |\n" +
      "| Penny | Penny Weg 1 | Weg 1 | 50.95000, 6.97000 | 100001 | yes |\n";
    const r = setup({ "Stores.md": table }, answer(asked));
    await r.fetcher.run();
    expect(parseCatalog(r.texts.get("Prices/Penny.md") ?? "")).toMatchObject({
      ok: true,
      catalog: { header: { market: "100001" } },
    });
    expect(asked.some((u) => u.includes("hand"))).toBe(false);
  });
});

describe("one request at a time for the whole plugin", () => {
  const timers = () =>
    vi.stubGlobal("window", {
      // the pause of a second fires at once, the timeout of a request (30 s) is the real one and is cleared by the answer
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms > 5000 ? ms : 0),
      clearTimeout: (id: number) => clearTimeout(id),
    });
  beforeAll(timers);
  afterAll(() => vi.unstubAllGlobals());

  const penny = (find: () => Promise<{ markets: [] }>): ChainSource => ({
    id: "penny",
    name: "Penny",
    parser: "penny@1",
    hosts: ["www.penny.de"],
    needsMarket: true,
    findMarkets: find,
    fetchOffers: async () => ({ status: "ok", products: [], urls: [] }),
  });

  it("a search sends nothing while a fetch is on, and a fetch does nothing while a search is on", async () => {
    const gate = new RequestGate();
    const sent: string[] = [];
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => (release = resolve));
    const slow: Transport = async (url) => {
      sent.push(url);
      await hold;
      return { status: 404, text: "", headers: {}, bytes: 0 };
    };
    const r = setup({}, slow, "# List\n", { gate });
    const finder = new StoreFinder(undefined, undefined, gate, () => true);
    let searched = 0;
    const chain = penny(async () => (searched++, { markets: [] }));
    const running = r.fetcher.run();
    await vi.waitFor(() => expect(sent.length).toBe(1));
    expect(gate.held()).toBe("fetch");
    const blocked = await finder.search({ town: "Köln" }, [chain], () => undefined);
    expect(searched).toBe(0);
    expect(blocked.map((x) => x.status)).toEqual(["cancelled"]);
    release();
    await running;
    expect(gate.held()).toBeNull();
    // free again: the search goes through, and during it a fetch is not started
    let inSearch: Promise<void> | undefined;
    const during = penny(async () => {
      inSearch = r.fetcher.run();
      await inSearch;
      return { markets: [] };
    });
    const before = r.asked.length + sent.length;
    const found = await finder.search({ town: "Köln" }, [during], () => undefined);
    expect(found.map((x) => x.status)).toEqual(["none"]);
    expect(r.asked.length + sent.length).toBe(before);
    expect(gate.held()).toBeNull();
  });
  it("lets go of the gate when the run fails or ends", async () => {
    const gate = new RequestGate();
    const r = setup({}, undefined, "# List\n", { gate });
    await r.fetcher.run();
    expect(gate.held()).toBeNull();
  });
  it("the search after a run keeps the pause of one second to the host the run asked last", async () => {
    const gate = new RequestGate();
    const r = setup({}, undefined, "# List\n", { gate });
    await r.fetcher.run();
    const pauses: number[] = [];
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void, ms: number) => (pauses.push(ms), setTimeout(fn, 0)),
      clearTimeout: (id: number) => clearTimeout(id),
    });
    const finder = new StoreFinder(
      async () => ({ status: 200, text: "x", headers: {}, bytes: 1 }),
      undefined,
      gate,
      () => true,
    );
    const chain: ChainSource = {
      id: "aldi-nord",
      name: "Aldi",
      parser: "x@1",
      hosts: ["www.aldi-nord.de"],
      needsMarket: false,
      findMarkets: async (_q, get) => (await get("https://www.aldi-nord.de/filialen"), { markets: [] }),
      fetchOffers: async () => ({ status: "ok", products: [], urls: [] }),
    };
    await finder.search({ town: "Köln" }, [chain], () => undefined);
    timers();
    expect(pauses.some((ms) => ms > 0 && ms <= 1000)).toBe(true);
  });
});

describe("regular prices of a store", () => {
  // The guarded get pauses between requests to a host with the window's timers (the plugin runs in a browser).
  beforeAll(() => void vi.stubGlobal("window", { setTimeout, clearTimeout }));
  afterAll(() => void vi.unstubAllGlobals());
  it("a run whose only result is a dead stored page still writes the note and drops its row", async () => {
    const first = setup();
    await first.fetcher.run();
    const read = parseCatalog(first.texts.get("Prices/Aldi Nord.md")!);
    if (!read.ok) throw new Error("note not readable");
    const row = {
      product: "Butter",
      brand: "",
      price: 1.99,
      amount: "250 g",
      unitPrice: "",
      seen: "2026-11-01",
      kind: "regular" as const,
      id: "r-20",
      page: "/produkt/butter-20.html",
    };
    const note = formatCatalog({ ...read.catalog, regular: [row] }, "Aldi", "en");
    // The stored page answers 404; the search finds the same butter on offer today: no row, no miss, only a dead page.
    const offer = { from: "2026-12-07", until: "2026-12-13", strike: 4.99 };
    const r = setup(
      { "Prices/Aldi Nord.md": note },
      async (url) => {
        const path = url.replace("https://www.aldi-nord.de", "");
        const body: Record<string, string> = {
          "/sitemaps/.aldi-nord-sitemap-products.xml": sitemap(["/produkt/butter-21.html"]),
          "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 1.99, promo: offer }),
        };
        const text = body[path] ?? "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      },
      "# List\n\n- [ ] Butter\n",
    );
    await r.fetcher.run();
    const after = parseCatalog(r.texts.get("Prices/Aldi Nord.md")!);
    expect(after.ok && after.catalog.regular.map((x) => x.id)).toEqual([]);
  });
});
