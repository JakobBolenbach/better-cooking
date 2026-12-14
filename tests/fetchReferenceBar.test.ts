// The bar and the run agree on Aldi Nord when it is a chain target only by rule 3 and a reference note is all the vault holds (issue #610, ADR 0012 D9).
import { beforeAll, expect, it, vi } from "vitest";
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
    constructor(_m?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p, requestUrl: vi.fn() };
});
import { PriceFetcher } from "../src/fetchPricesService";
import { PriceCatalogs } from "../src/priceCatalogService";
import { recordSearch } from "../src/searchState";
import type { Transport } from "../src/priceFetch";
import { normalWeek } from "./chains/aldiNordFixtures";
import { fakeVault } from "./vaultFake";
import { formatCatalog } from "../src/priceCatalogWrite";
import { barModel } from "../src/fetchBar";
const FRONT = "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n";
const STORES = FRONT;
const TODAY = new Date(2026, 11, 8, 9, 30);
beforeAll(() =>
  vi.stubGlobal("window", {
    setTimeout: (fn: () => void) => setTimeout(fn, 0),
    clearTimeout: (id: number) => clearTimeout(id),
  }),
);
it("Aldi Nord chain-wide (its search failed) with a reference note: the run fetches its offers, the note is the chain's, the bar is quiet (issue #610)", async () => {
  const ref = formatCatalog(
    {
      header: {
        chain: "aldi-nord",
        format: "chain",
        reference: true,
        sources: [],
        misses: [],
        attempt: { day: "2026-12-01", result: "ok" },
      },
      offers: [],
      regular: [],
    },
    "Aldi Nord",
    "en",
  );
  const v = fakeVault({ "Stores.md": STORES, "Preise/Aldi Nord.md": ref });
  const catalogs = new PriceCatalogs({
    app: { vault: v.vault } as never,
    noteLang: () => "en",
    lists: { settle: async () => undefined, storesPath: () => "Stores.md" },
  });
  const state: Record<string, unknown> = { confirmed: true, auto: true, ref: true };
  const local = (k: string) => ({ load: () => state[k], save: (x: unknown) => void (state[k] = x) });
  const record = recordSearch(
    undefined,
    { lat: 50.94, lng: 6.96 },
    15,
    [{ id: "aldi-nord", status: "failed", incomplete: false }],
    "2026-12-08",
  );
  const transport: Transport = async (url) => {
    const text = url.endsWith("/angebote.html") ? normalWeek() : "";
    return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
  };
  const f = new PriceFetcher({
    shoppingText: async () => "# List\n\n- [ ] 1 kg Mehl\n",
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: local("confirmed"),
    autoSwitch: local("auto"),
    autoTries: local("tries"),
    referenceConfirmation: local("ref"),
    reference: () => true,
    now: () => TODAY,
    searchRecord: () => record,
    transport,
  });
  const before = barModel(
    STORES,
    await catalogs.readTexts(),
    "2026-12-08",
    true,
    f.searches(STORES),
    f.foundRegions(STORES),
  );
  expect(before.staleNoWeek).toBe(true);
  await f.run();
  const text = v.texts.get("Preise/Aldi Nord.md") ?? "";
  expect(text).not.toContain("reference: true");
  expect(text).toContain("fetched: 2026-12-08");
  const after = barModel(
    STORES,
    await catalogs.readTexts(),
    "2026-12-08",
    true,
    f.searches(STORES),
    f.foundRegions(STORES),
  );
  expect(after).toMatchObject({ staleNoWeek: false });
  expect(after.stale).toBeUndefined();
});
