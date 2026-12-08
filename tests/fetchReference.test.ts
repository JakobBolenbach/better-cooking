// The reference fetch (#337, ADR 0012 D9): Aldi Nord's regular prices for the items no chain of the plan prices, also without an Aldi Nord store; the setting, the notice,
// regular prices only, the smaller budget, no place or list item goes out. Self-written pages (tests/chains/aldiNordFixtures.ts).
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
import { DEFAULTS } from "../src/settings";
import { referenceItems, referenceTarget } from "../src/fetchReference";
import { planStore } from "../src/fetchPlan";
import { parseCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import { AUTO_REFERENCE_BUDGET_BYTES, REFERENCE_BUDGET_BYTES } from "../src/priceFetch";
import type { Transport } from "../src/priceFetch";
import { summarizeRun } from "../src/fetchStatus";
import { aldiNord } from "../src/chains/aldiNord";
import { productPage, sitemap } from "./chains/aldiNordFixtures";
import { fakeVault } from "./vaultFake";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
// A place and one Penny stop that prices the milk by hand; no Aldi Nord store anywhere.
const STORES = `---\nplace: 50667 Musterstadt\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n${HEAD}| Penny | Penny Nord | | 50.95000, 6.96000 | 100001 | auto |\n\n## Prices\n\n${PRICE}| Penny | Milch | | 1,00 | 1 l | | | 2026-12-01 | manual |\n`;
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] 250 g Butter\n";
const TODAY = new Date(2026, 11, 8, 9, 30);
const PAGES: Record<string, string> = {
  "/sitemaps/.aldi-nord-sitemap-products.xml": sitemap(["/produkt/weizenmehl-31.html", "/produkt/butter-32.html"]),
  "/produkt/weizenmehl-31.html": productPage({ id: "31", name: "Weizenmehl Type 405", price: 0.89, unit: "1 kg" }),
  "/produkt/butter-32.html": productPage({ id: "32", name: "Butter", price: 1.79, unit: "250 g" }),
};

function setup(
  over: {
    reference?: boolean;
    stores?: string;
    shopping?: string | (() => string);
    ticked?: boolean | "never";
    record?: unknown;
  } = {},
) {
  const v = fakeVault({ "Stores.md": over.stores ?? STORES });
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: { vault: v.vault } as never, noteLang: () => "en", lists });
  const all: string[] = [];
  const clock = { day: TODAY };
  const transport: Transport = async (url) => {
    all.push(url);
    const text = PAGES[url.replace("https://www.aldi-nord.de", "")] ?? "";
    return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
  };
  const host: Partial<FetchHost> = {
    ...(over.reference === undefined ? {} : { reference: () => over.reference as boolean }),
    ...(over.record === undefined ? {} : { searchRecord: () => over.record }),
  };
  const device: Record<string, unknown> = {
    confirmed: true,
    auto: true,
    ref: over.ticked === "never" ? undefined : (over.ticked ?? true),
  };
  const local = (key: string) => ({ load: () => device[key], save: (x: unknown) => void (device[key] = x) });
  const fetcher = new PriceFetcher({
    shoppingText: async () => (typeof over.shopping === "function" ? over.shopping() : (over.shopping ?? LIST)),
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: local("confirmed"),
    autoSwitch: local("auto"),
    referenceConfirmation: local("ref"),
    autoTries: local("tries"),
    now: () => clock.day,
    transport,
    ...host,
  });
  // Penny (in use, with a stop) is asked too and answers 404 here; what matters is what goes to Aldi Nord.
  return {
    ...v,
    fetcher,
    clock,
    get asked() {
      return all.filter((u) => u.includes("aldi-nord.de"));
    },
    all,
  };
}

describe("the target", () => {
  it("is Aldi Nord without stops or market, for reference only, when the setting is on", () => {
    const t = referenceTarget(true, []);
    expect(t).toMatchObject({
      id: "aldi-nord",
      name: "Aldi Nord",
      status: "ready",
      reference: true,
      stops: [],
      market: null,
    });
    expect(t?.chain).toBe(aldiNord);
  });
  it("is none when the setting is off or when Aldi Nord is in use anyway", () => {
    expect(referenceTarget(false, [])).toBeUndefined();
    const own = { ...referenceTarget(true, [])!, reference: undefined };
    delete own.reference;
    expect(referenceTarget(true, [own])).toBeUndefined();
  });
  it("still comes when Aldi Nord is only a wide target (rule 3, no store in use): that run asks for offers, no regular prices", () => {
    const wide = { ...referenceTarget(true, [])!, reference: undefined, wide: true as const };
    delete wide.reference;
    expect(referenceTarget(true, [wide])?.reference).toBe(true);
  });
});

describe("the items it asks for", () => {
  it("are the ones no chain of the plan prices", () => {
    const items = referenceItems(LIST, STORES, {}, "2026-12-08");
    expect(items.map((i) => i.name)).toEqual(["Mehl", "Butter"]);
  });
  it("are all of the list when there are no stores", () => {
    expect(referenceItems(LIST, "# Stores\n", {}, "2026-12-08")).toHaveLength(3);
  });
  it("are none for an empty list", () => {
    expect(referenceItems("# List\n", STORES, {}, "2026-12-08")).toEqual([]);
  });
});

describe("a plan for the reference target reads regular prices only", () => {
  it("has no offers even when the note has none", () => {
    const wanted = referenceItems(LIST, STORES, {}, "2026-12-08");
    const plan = planStore(aldiNord, undefined, wanted, "2026-12-08", { regularOnly: true });
    expect(plan.offers).toBe(false);
    expect(plan.wanted.map((w) => w.name)).toEqual(["Mehl", "Butter"]);
    expect(planStore(aldiNord, undefined, wanted, "2026-12-08", {}).offers).toBe(true);
  });
  it("has its own budgets: 2 MB automatically, 6 MB on the button", () => {
    expect(AUTO_REFERENCE_BUDGET_BYTES).toBe(2 * 1024 * 1024);
    expect(REFERENCE_BUDGET_BYTES).toBe(6 * 1024 * 1024);
  });
});

describe("a run", () => {
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());
  it("reads Aldi Nord's regular prices for the unpriced items without an Aldi Nord store, and writes no offers", async () => {
    const r = setup({ reference: true });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toContain("Aldi Nord");
    const note = parseCatalog(r.texts.get("Prices/Aldi Nord.md") ?? "");
    expect(note.ok && note.catalog.regular.map((x) => x.product).sort()).toEqual(["Butter", "Weizenmehl Type 405"]);
    expect(note.ok && note.catalog.offers).toEqual([]);
    // no offers page and no store list: only the sitemap and the product pages
    expect(r.asked.every((u) => u.startsWith("https://www.aldi-nord.de/"))).toBe(true);
    expect(r.asked.some((u) => u.includes("angebote"))).toBe(false);
    // nothing of the place or of the list goes out except the product pages' own addresses
    expect(r.asked.join(" ")).not.toMatch(/Musterstadt|50667|Milch/);
  });
  it("asks product pages when Aldi Nord is a wide target too (its search failed, no store in use), and keeps one note of the chain proper", async () => {
    const record = { at: "50.94,6.96,15", day: "2026-12-08", chains: { "aldi-nord": "failed" } };
    const r = setup({ reference: true, record });
    await r.fetcher.run();
    expect(r.asked.some((u) => u.includes("/produkt/"))).toBe(true);
    const text = r.texts.get("Prices/Aldi Nord.md") ?? "";
    expect(text).not.toContain("reference: true");
    const note = parseCatalog(text);
    expect(note.ok && note.catalog.regular.map((x) => x.product).sort()).toEqual(["Butter", "Weizenmehl Type 405"]);
  });
  it("asks the product pages again after 30 days when Aldi Nord stays a wide target: its own rows are no price of the plan for the reference check", async () => {
    const record = { at: "50.94,6.96,15", day: "2026-12-08", chains: { "aldi-nord": "failed" } };
    const r = setup({ reference: true, record });
    await r.fetcher.run();
    expect(r.asked.some((u) => u.includes("/produkt/"))).toBe(true);
    const before = r.asked.length;
    r.clock.day = new Date(2027, 0, 17, 9, 30);
    await r.fetcher.run();
    expect(r.asked.slice(before).some((u) => u.includes("/produkt/"))).toBe(true);
  });
  it("marks the note it creates as a note of the reference fetch (it carries no candidacy for the plan)", async () => {
    const r = setup({ reference: true });
    await r.fetcher.run();
    const text = r.texts.get("Prices/Aldi Nord.md") ?? "";
    expect(text).toContain("reference: true");
    const read = parseCatalog(text);
    expect(read.ok && read.catalog.header.reference).toBe(true);
  });
  it("does not ask Aldi Nord when the setting is off", async () => {
    const r = setup({ reference: false });
    await r.fetcher.run();
    expect(r.asked).toEqual([]);
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeUndefined();
  });
  it("does not ask Aldi Nord when the setting is on but this device never ticked the box (also not in an automatic try), and asks for the box", async () => {
    const r = setup({ reference: true, ticked: "never" });
    expect(r.fetcher.referenceAsk(STORES)).toBe(true);
    await r.fetcher.run();
    await r.fetcher.auto();
    expect(r.asked).toEqual([]);
    r.fetcher.confirmReference(true);
    expect(r.fetcher.referenceAsk(STORES)).toBe(false);
    await r.fetcher.run();
    expect(r.asked.length).toBeGreaterThan(0);
  });
  it("a no is its own state: after the device declined the box, no notice comes again, nothing is asked of Aldi Nord, and the way back is offered", async () => {
    const r = setup({ reference: true, ticked: "never" });
    expect(r.fetcher.referenceDeclined(STORES)).toBe(false);
    r.fetcher.confirmReference(false);
    expect(r.fetcher.referenceAsk(STORES)).toBe(false);
    expect(r.fetcher.referenceDeclined(STORES)).toBe(true);
    await r.fetcher.run();
    await r.fetcher.auto();
    expect(r.asked).toEqual([]);
    r.fetcher.confirmReference(true);
    expect(r.fetcher.referenceDeclined(STORES)).toBe(false);
    await r.fetcher.run();
    expect(r.asked.length).toBeGreaterThan(0);
  });
  it("confirm without an answer for the box (no reference chain in the notice) stores nothing for it; with an answer it stores it", () => {
    const r = setup({ reference: true, ticked: "never", stores: STORES });
    r.fetcher.confirm(false, undefined);
    expect(r.fetcher.referenceAsk(STORES)).toBe(true);
    r.fetcher.confirm(false, false);
    expect(r.fetcher.referenceAsk(STORES)).toBe(false);
  });
  it("asks for the box only when the run would ask Aldi Nord as a reference chain: not when a store of Aldi Nord is in use, whatever the setting says", () => {
    const own = STORES.replace(
      "| Penny | Penny Nord |",
      "| Aldi Nord | Aldi Nord Nord | | 50.94500, 6.96000 | 200001 | auto |\n| Penny | Penny Nord |",
    );
    const r = setup({ reference: true, ticked: "never", stores: own });
    expect(r.fetcher.chainsInUse(own).some((c) => c.reference)).toBe(false);
    expect(r.fetcher.referenceAsk(own)).toBe(false);
    expect(setup({ reference: true, ticked: "never" }).fetcher.referenceAsk(own)).toBe(false);
    expect(setup({ reference: false, ticked: "never" }).fetcher.referenceAsk(STORES)).toBe(false);
  });
  it("asks only for what no chain of the plan prices after the chains of the same run (first run, no notes yet)", async () => {
    // Penny answers 404 here, so after its run Milch is priced by the price book row and the rest is missing: Milch is never asked.
    const r = setup({ reference: true });
    await r.fetcher.run();
    expect(r.asked.join(" ")).not.toMatch(/milch/i);
    expect(r.asked.some((u) => u.includes("weizenmehl") || u.includes("butter"))).toBe(true);
  });
  it("ends with a final state for Aldi Nord when the chains of the run left nothing to ask", async () => {
    // The first read of the list (the plan before the run) has unpriced items, the second (after the chains) has only the milk the price book prices.
    let reads = 0;
    const r = setup({ reference: true, shopping: () => (++reads === 1 ? LIST : "# List\n\n- [ ] 1 l Milch\n") });
    const fetcher = r.fetcher;
    await fetcher.run();
    const entry = fetcher.state().entries?.find((e) => e.name === "Aldi Nord");
    expect(entry?.skipped).toBe("nothingToAsk");
    expect(summarizeRun(fetcher.state().entries ?? [], "en")).toContain("Aldi Nord: nothing to ask");
    expect(r.asked).toEqual([]);
    expect(reads).toBe(2);
  });
  it("ends with the same final state when every item had a price before the run", async () => {
    const r = setup({ reference: true, shopping: "# List\n\n- [ ] 1 l Milch\n" });
    await r.fetcher.run();
    const entry = r.fetcher.state().entries?.find((e) => e.name === "Aldi Nord");
    expect(entry?.skipped).toBe("nothingToAsk");
    expect(summarizeRun(r.fetcher.state().entries ?? [], "en")).toContain("Aldi Nord: nothing to ask");
    expect(r.asked).toEqual([]);
  });
  it("an automatic try with every item priced shows no line and uses no try", async () => {
    const r = setup({ reference: true, shopping: "# List\n\n- [ ] 1 l Milch\n" });
    await r.fetcher.auto();
    expect(r.fetcher.state().entries?.find((e) => e.name === "Aldi Nord")).toBeUndefined();
    expect(r.asked).toEqual([]);
  });
  it("with the setting as shipped (on) and no tick on this device: the notice offers the box, an automatic try and the button ask Aldi Nord nothing", async () => {
    const r = setup({ reference: DEFAULTS.shopReference, ticked: "never" });
    expect(r.fetcher.chainsInUse(STORES).some((c) => c.reference && c.name === "Aldi Nord")).toBe(true);
    expect(r.fetcher.referenceAsk(STORES)).toBe(true);
    await r.fetcher.auto();
    await r.fetcher.run();
    expect(r.asked).toEqual([]);
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeUndefined();
  });
  it("does not ask Aldi Nord when the host has no setting", async () => {
    const r = setup();
    await r.fetcher.run();
    expect(r.asked).toEqual([]);
  });
  it("does not ask for anything when every item has a price in the plan", async () => {
    const r = setup({ reference: true, shopping: "# List\n\n- [ ] 1 l Milch\n" });
    await r.fetcher.run();
    expect(r.asked).toEqual([]);
  });
  it("an automatic try asks it too, at most once a day", async () => {
    const r = setup({ reference: true });
    await r.fetcher.auto();
    const first = r.asked.length;
    expect(first).toBeGreaterThan(0);
    expect(parseCatalog(r.texts.get("Prices/Aldi Nord.md") ?? "").ok).toBe(true);
    await r.fetcher.auto();
    expect(r.asked.length).toBe(first);
  });
  it("an automatic try does not ask it when the setting is off", async () => {
    const r = setup({ reference: false });
    await r.fetcher.auto();
    expect(r.asked).toEqual([]);
  });
  it("names Aldi Nord in the notice as a reference chain, with its host", () => {
    const r = setup({ reference: true });
    const chains = r.fetcher.chainsInUse(STORES);
    expect(chains.find((c) => c.reference)).toEqual({
      name: "Aldi Nord",
      hosts: [...aldiNord.hosts],
      reference: true,
    });
    expect(aldiNord.hosts).toContain("www.aldi-nord.de");
    expect(
      setup({ reference: false })
        .fetcher.chainsInUse(STORES)
        .some((c) => c.reference),
    ).toBe(false);
  });
});
