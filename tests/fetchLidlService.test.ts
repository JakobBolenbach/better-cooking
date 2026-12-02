// "Fetch prices" for Lidl's flyer over a fake vault, a fake transport and a fake PDF reader (#238, ADR 0012 "fetched prices"): the flyer is read only by a run
// with `large` (the user's tap that names the size), once per region and week, and its bytes reach nothing but the reader.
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
  return { TFile, Notice, normalizePath: (p: string) => p, requestUrl: vi.fn(), loadPdfJs: vi.fn() };
});

import { PriceFetcher, type FetchHost } from "../src/fetchPricesService";
import { summarizeRun } from "../src/fetchStatus";
import { parseCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import type { BinaryTransport, Transport } from "../src/priceFetch";
import type { TextItem } from "../src/chains/types";
import { normalWeek } from "./chains/aldiNordFixtures";
import { header, sideTile } from "./chains/lidlFixtures";
import { flyerJson, overview, WEEK1 } from "./chains/lidlFlyerFixtures";
import { fakeVault } from "./vaultFake";

const SLUG5 = "aktionsprospekt-30-11-2026-05-12-2026-reg005";
const STORES =
  "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 5\n";
const TODAY = new Date(2026, 11, 2, 9, 30);
const MARK = 0x5a;
/** A page with six fresh-produce tiles (a first fetch needs at least five rows). */
const page = (): TextItem[] => [
  header(),
  ...Array.from({ length: 6 }, (_, i) =>
    sideTile(14 + (i % 3) * 150, 100 + Math.floor(i / 3) * 150, {
      name: [`Beispiel Obst ${"abcdef"[i]}`],
      small: ["Ursprung: Spanien", "Klasse I", "Je 1 kg"],
      price: `${i + 1}.99*`,
      priceDx: 60,
    }),
  ).flat(),
];

function setup(
  opts: {
    stores?: string;
    shopping?: string;
    host?: Partial<FetchHost>;
    hang?: boolean;
    pages?: () => TextItem[][];
    notes?: Record<string, string>;
  } = {},
) {
  const v = fakeVault({ "Stores.md": opts.stores ?? STORES, ...opts.notes });
  // every call into the vault or its adapter is recorded with its arguments
  const calls: { name: string; args: unknown[] }[] = [];
  type Fn = (...a: unknown[]) => unknown;
  const wrap =
    (name: string, fn: Fn): Fn =>
    (...args) => {
      calls.push({ name, args });
      return fn(...args);
    };
  const vault = new Proxy(v.vault, {
    get: (t, k) => {
      const member: unknown = Reflect.get(t, k);
      return typeof member === "function" ? wrap(String(k), member as Fn) : member;
    },
  });
  const adapter = new Proxy(
    {},
    {
      get:
        (_, k) =>
        (...args: unknown[]) =>
          void calls.push({ name: `adapter.${String(k)}`, args }),
    },
  );
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({
    app: { vault: Object.assign(vault, { adapter }) } as never,
    noteLang: () => "en",
    lists,
  });
  const asked: string[] = [];
  const downloads: string[] = [];
  const reads: ArrayBuffer[] = [];
  const transport: Transport = async (url) => {
    asked.push(url);
    const path = url.replace("https://endpoints.leaflets.schwarz", "");
    const text = path.startsWith("/v4/overview")
      ? overview(WEEK1)
      : path.startsWith("/v4/flyer")
        ? flyerJson(path.includes("region_id=5") ? SLUG5 : "aktionsprospekt-30-11-2026-05-12-2026-nat001")
        : url.endsWith("/angebote.html")
          ? normalWeek()
          : "";
    return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
  };
  const binaryTransport: BinaryTransport = async (url) => {
    downloads.push(url);
    if (opts.hang) return new Promise(() => undefined);
    const data = new ArrayBuffer(64);
    new Uint8Array(data).fill(MARK);
    new Uint8Array(data).set(new TextEncoder().encode("%PDF-1.7"));
    return { status: 200, headers: { "content-type": "application/pdf" }, data, bytes: data.byteLength };
  };
  const pdf = async (data: ArrayBuffer): Promise<TextItem[][]> => {
    reads.push(data);
    return opts.pages ? opts.pages() : [page()];
  };
  const states: { step: string; since?: number }[] = [];
  const fetcher = new PriceFetcher({
    shoppingText: async () => opts.shopping ?? "# List\n",
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: { load: () => true, save: () => undefined },
    now: () => TODAY,
    transport,
    binaryTransport,
    pdf,
    ...opts.host,
  });
  fetcher.subscribe(() => {
    for (const s of fetcher.state().stores)
      if (s.name === "Lidl Musterstadt") states.push({ step: s.step, since: s.since });
  });
  return { ...v, fetcher, asked, downloads, reads, calls, states };
}

describe("Lidl's flyer in a run", () => {
  beforeAll(() =>
    vi.stubGlobal("window", {
      // The pause per host fires at once; the long timeouts (30 s, 180 s) never do.
      setTimeout: (fn: () => void, ms?: number) => ((ms ?? 0) >= 10_000 ? 0 : setTimeout(fn, 0)),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());

  it("is not touched by a run without `large` (the button 'Fetch prices', an automatic fetch): no request, no line, no note", async () => {
    const r = setup();
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi"]);
    expect(r.asked.some((u) => u.includes("leaflets") || u.includes("lidl"))).toBe(false);
    expect(r.downloads).toEqual([]);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toBeUndefined();
    await r.fetcher.run({ force: true, auto: undefined } as never);
    expect(r.downloads).toEqual([]);
  });

  it("is read by a run with `large`, and only that store: note with offers, the flyer's id, the dropped count, progress steps", async () => {
    const r = setup();
    await r.fetcher.run({ large: true });
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl Musterstadt"]);
    expect(r.asked.some((u) => u.includes("aldi-nord"))).toBe(false);
    expect(r.downloads).toEqual([`https://assets.leaflets.schwarz/leaflets/pdfs/${SLUG5}/Aktionsprospekt.pdf`]);
    const note = parseCatalog(r.texts.get("Prices/Lidl Musterstadt.md")!);
    expect(note.ok && note.catalog.header).toMatchObject({
      chain: "lidl",
      market: "DE90001",
      region: "5",
      flyer: SLUG5,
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
    await r.fetcher.run({ large: true, force: true });
    expect(r.downloads).toHaveLength(2);
  });

  it("does not load a flyer again that was read and not accepted: the second tap downloads nothing, a forced one does", async () => {
    const r = setup({ pages: () => [[header()]] });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toContain(`tried: ${SLUG5}@lidl@1`);
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain("Lidl Musterstadt");
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    await r.fetcher.run({ large: true, force: true });
    expect(r.downloads).toHaveLength(2);
  });

  it("loads at most one flyer per run: two stores of two regions download once, the second says it was cut", async () => {
    const two = `${STORES}\n## Lidl Neudorf\n- Chain: lidl\n- Market: DE90003 · Lidl, Hauptstr. 5, 12346 Neudorf\n- Region: 0\n`;
    const r = setup({ stores: two });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Lidl Musterstadt", "Lidl Neudorf"]);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toContain("flyer: " + SLUG5);
    expect(r.texts.get("Prices/Lidl Neudorf.md")).toBeUndefined();
    // the next tap reads the other region's flyer (the first one is known now)
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(2);
    expect(r.texts.get("Prices/Lidl Neudorf.md")).toContain("nat001");
  });

  it("loads one flyer for two stores of one region whose notes know different flyers", async () => {
    const two = `${STORES}\n## Lidl Neudorf\n- Chain: lidl\n- Market: DE90003 · Lidl, Hauptstr. 5, 12346 Neudorf\n- Region: 5\n`;
    const first = setup();
    await first.fetcher.run({ large: true });
    const note = first.texts.get("Prices/Lidl Musterstadt.md")!;
    const old = (slug: string) =>
      note
        .split(SLUG5)
        .join(slug)
        .replace(/^fetched: .*$/m, "fetched: 2026-11-24T09:30")
        .replace(/^week: .*$/m, "week: 2026-11-23..2026-11-28");
    const r = setup({
      stores: two,
      notes: { "Prices/Lidl Musterstadt.md": old("last-week"), "Prices/Lidl Neudorf.md": old("week-before") },
    });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toContain("flyer: " + SLUG5);
    expect(r.texts.get("Prices/Lidl Neudorf.md")).toContain("flyer: " + SLUG5);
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

  it("the first-run notice of the normal fetch does not list Lidl, whose own question names the size", () => {
    const r = setup();
    expect(r.fetcher.chainsInUse(STORES).map((c) => c.name)).toEqual(["Aldi Nord"]);
  });
});
