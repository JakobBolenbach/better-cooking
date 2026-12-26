// The chains of one run side by side (#387, ADR 0012 amended 04.12.2026): what runs at once, what must not, and the shared state of the run
// (progress, summary lines, tries of the day, byte budgets, the gate, the notes). Over a fake vault and a fake transport with a latency.
import { beforeAll, describe, expect, it, vi } from "vitest";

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
import { parseCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import { RequestGate } from "../src/requestGate";
import { recordSearch } from "../src/searchState";
import type { StoreProgress } from "../src/fetchProgress";
import type { Transport } from "../src/priceFetch";
import { normalWeek } from "./chains/aldiNordFixtures";
import { COLA, runTable } from "./chains/aldiSuedFixtures";
import { fakeVault } from "./vaultFake";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const FRONT = "---\nplace: 50667 Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n\n## Branches\n\n";
const STORES = `${FRONT}${HEAD}| Aldi Nord | Aldi | x | 50.95000, 6.96000 | | auto |\n`;
// A device whose search for Aldi Süd found nothing: the chain is asked chain-wide, with no stop (the same trick as tests/fetchPricesService.test.ts).
const RECORD = recordSearch(
  undefined,
  { lat: 50.94, lng: 6.96 },
  15,
  [{ id: "aldi-sued", status: "none", incomplete: true }],
  "2026-12-08",
);
const TODAY = new Date(2026, 11, 8, 9, 30);
const LATENCY = 15;
const SUED = runTable(["1"], [[COLA]]);

/** The pages of the two chains by host; a path that is not here is a 404. */
function pageOf(url: string): string {
  const u = new URL(url);
  if (u.hostname === "www.aldi-nord.de") return u.pathname === "/angebote.html" ? normalWeek() : "";
  const hit = SUED[u.pathname + u.search];
  return typeof hit === "string" ? hit : "";
}

/** A transport with a latency that sees what runs at the same time. */
function watch(over: { bytes?: (url: string) => number | undefined } = {}) {
  const inflight = new Map<string, number>();
  const seen = { total: 0, perHost: 0 };
  const log: { url: string; host: string; start: number; end: number }[] = [];
  const transport: Transport = async (url) => {
    const host = new URL(url).hostname;
    const start = Date.now();
    inflight.set(host, (inflight.get(host) ?? 0) + 1);
    const total = [...inflight.values()].reduce((a, b) => a + b, 0);
    seen.total = Math.max(seen.total, total);
    seen.perHost = Math.max(seen.perHost, inflight.get(host) ?? 0);
    await new Promise((r) => setTimeout(r, LATENCY));
    inflight.set(host, (inflight.get(host) ?? 1) - 1);
    log.push({ url, host, start, end: Date.now() });
    const text = pageOf(url);
    return { status: text ? 200 : 404, text, headers: {}, bytes: over.bytes?.(url) ?? text.length };
  };
  return { transport, seen, log };
}

function setup(
  transport: Transport,
  host: Partial<FetchHost> = {},
  stores = STORES,
  device: Record<string, unknown> = {},
) {
  const v = fakeVault({ "Stores.md": stores });
  const catalogs = new PriceCatalogs({
    app: { vault: v.vault } as never,
    noteLang: () => "en",
    lists: { settle: async () => undefined, storesPath: () => "Stores.md" },
  });
  const state: Record<string, unknown> = { confirmed: true, auto: true, ...device };
  const local = (key: string) => ({ load: () => state[key], save: (x: unknown) => void (state[key] = x) });
  const fetcher = new PriceFetcher({
    shoppingText: async () => "# List\n",
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: local("confirmed"),
    autoSwitch: local("auto"),
    autoTries: local("tries"),
    referenceConfirmation: local("ref"),
    now: () => TODAY,
    searchRecord: () => RECORD,
    transport,
    ...host,
  });
  return { ...v, fetcher, state };
}

describe("two chains of one run", () => {
  // The pause per host is the device's timer: here it is short; the timeouts (30 s) are the real ones and are cleared when the answer is in.
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, (ms ?? 0) <= 1000 ? 5 : ms),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );

  it("ask at the same time, but never one host twice at a time", async () => {
    const w = watch();
    const r = setup(w.transport);
    await r.fetcher.run();
    expect(w.seen.total).toBe(2);
    expect(w.seen.perHost).toBe(1);
    expect(w.log.some((x) => x.host === "www.aldi-nord.de")).toBe(true);
    expect(w.log.some((x) => x.host === "prospekt.aldi-sued.de")).toBe(true);
  });

  it("keep the lines of the summary in the order of the Stores note, whoever ends first", async () => {
    // Aldi Nord is slow: Aldi Süd ends first.
    const w = watch();
    const slow: Transport = async (url) => {
      if (url.includes("aldi-nord")) await new Promise((r) => setTimeout(r, 60));
      return w.transport(url);
    };
    const r = setup(slow);
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord", "Aldi Süd"]);
    const ends = (host: string) => Math.max(...w.log.filter((x) => x.host === host).map((x) => x.end));
    expect(ends("prospekt.aldi-sued.de")).toBeLessThan(ends("www.aldi-nord.de"));
  });

  it("show both chains in the bar at once and each step of a chain stays when the other one moves", async () => {
    const w = watch();
    const r = setup(w.transport);
    const snaps: string[][] = [];
    r.fetcher.subscribe(() => snaps.push(r.fetcher.state().stores.map((s) => `${s.name}:${s.step}`)));
    await r.fetcher.run();
    // At some moment both chains are being read, and a chain that is done is not set back by the other one's later step.
    expect(snaps.some((s) => s.join() === "Aldi Nord:offers,Aldi Süd:offers")).toBe(true);
    for (const name of ["Aldi Nord", "Aldi Süd"]) {
      const steps = snaps.map((s) => s.find((x) => x.startsWith(`${name}:`))!.split(":")[1]);
      const done = steps.indexOf("done");
      expect(done).toBeGreaterThan(-1);
      expect(steps.slice(done).every((x) => x === "done")).toBe(true);
    }
    expect(r.fetcher.state().stores.map((s) => s.step)).toEqual(["done", "done"]);
    expect(r.fetcher.state().running).toBe(false);
  });

  it("write their own notes, also when the folder of the notes does not exist yet", async () => {
    const w = watch();
    const r = setup(w.transport);
    await r.fetcher.run();
    for (const name of ["Aldi Nord", "Aldi Süd"]) {
      const read = parseCatalog(r.texts.get(`Prices/${name}.md`) ?? "");
      expect(read.ok && read.catalog.offers.length, name).toBeGreaterThan(0);
    }
  });

  it("each have their own byte budget: a chain that spent its budget does not stop the other one", async () => {
    // Aldi Nord's answers claim 7 MB each (over its offers budget of 6 MB); Aldi Süd's are normal.
    const w = watch({ bytes: (url) => (url.includes("aldi-nord") ? 7 * 1024 * 1024 : undefined) });
    const r = setup(w.transport);
    await r.fetcher.run();
    const sued = parseCatalog(r.texts.get("Prices/Aldi Süd.md") ?? "");
    expect(sued.ok && sued.catalog.offers.length).toBeGreaterThan(0);
    const nord = r.fetcher.state().entries?.find((e) => e.name === "Aldi Nord");
    // Its next week's page was not asked for any more: a note, this week's offers are whole (#704).
    expect(nord?.outcome.note).toMatch(/preview page was not read/);
  });

  it("are both marked as tried today by an automatic try, none of the two marks lost", async () => {
    const w = watch();
    const r = setup(w.transport);
    await r.fetcher.auto();
    expect(r.state.tries).toEqual({ "aldi-nord": "2026-12-08", "aldi-sued": "2026-12-08" });
    // A second automatic try the same day asks nothing.
    const before = w.log.length;
    await r.fetcher.auto();
    expect(w.log.length).toBe(before);
  });

  it("hold the request gate for the whole run: no store search between the chains, and it is let go after the last one", async () => {
    const gate = new RequestGate();
    const w = watch();
    const r = setup(w.transport, { gate });
    const during: (string | null)[] = [];
    const taken: boolean[] = [];
    r.fetcher.subscribe(() => {
      during.push(gate.held());
      taken.push(gate.acquire("search") !== undefined);
    });
    await r.fetcher.run();
    expect(during.length).toBeGreaterThan(2);
    expect(during.slice(0, -1).every((h) => h === "fetch")).toBe(true);
    expect(taken.slice(0, -1).every((t) => !t)).toBe(true);
    expect(gate.held()).toBeNull();
  });

  it("are both ended by a cancel, none is left running, no request starts after it, and the gate is let go", async () => {
    const gate = new RequestGate();
    const w = watch();
    const r = setup(w.transport, { gate });
    const run = r.fetcher.run();
    await new Promise((x) => setTimeout(x, 5));
    const cancelledAt = Date.now();
    r.fetcher.cancel();
    await run;
    expect(r.fetcher.state().running).toBe(false);
    const entries = r.fetcher.state().entries ?? [];
    expect(entries).toHaveLength(2);
    // Both chains were cut short: neither ended as a normal "ok".
    expect(entries.map((e) => e.outcome.status)).not.toContain("ok");
    expect(gate.held()).toBeNull();
    // Whatever is still in flight may end, but nothing new is sent after the cancel.
    await new Promise((x) => setTimeout(x, 80));
    expect(w.log.filter((x) => x.start > cancelledAt)).toEqual([]);
  });

  it("keeps the lines and the notes of the chains when a listener throws as the first one is shown as done", async () => {
    // A listener of the state throws once, when the first chain is shown as done: the run goes on with the other chain.
    const gate = new RequestGate();
    const w = watch();
    const r = setup(w.transport, { gate });
    let thrown = false;
    r.fetcher.subscribe(() => {
      if (thrown || !r.fetcher.state().stores.some((s) => s.step === "done")) return;
      thrown = true;
      throw new Error("listener");
    });
    await r.fetcher.run();
    const entries = r.fetcher.state().entries ?? [];
    expect(entries.map((e) => e.name)).toEqual(["Aldi Nord", "Aldi Süd"]);
    // The listener threw after a chain was finished and written: both lines stay what they are (#688), both notes are written.
    expect(entries.filter((e) => e.outcome.status === "error")).toHaveLength(0);
    for (const e of entries) {
      const read = parseCatalog(r.texts.get(`Prices/${e.name}.md`) ?? "");
      expect(read.ok && read.catalog.offers.length).toBeGreaterThan(0);
    }
    expect(r.fetcher.state().running).toBe(false);
    expect(r.fetcher.state().stores.map((s) => s.step)).toEqual(["done", "done"]);
    expect(gate.held()).toBeNull();
  });

  it("start with the chain that asks the fewest requests", async () => {
    // Kaufland (two requests) is listed after Aldi Nord in the Stores note but is asked first.
    const stores = `${STORES}| Kaufland | Kaufland | x | 50.95500, 6.96000 | DE1234 | auto |\n`;
    const w = watch();
    const r = setup(w.transport, {}, stores);
    await r.fetcher.run();
    const first = [...w.log].sort((a, b) => a.start - b.start)[0];
    expect(first.host).toBe("filiale.kaufland.de");
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord", "Kaufland", "Aldi Süd"]);
  });

  it("start the reference step only after all chains are done", async () => {
    // No Aldi Nord store in use: the reference step (Aldi Nord's regular prices for what no chain prices) comes after Kaufland and Aldi Süd.
    const stores = `${FRONT}${HEAD}| Kaufland | Kaufland | x | 50.95500, 6.96000 | DE1234 | auto |\n`;
    const w = watch();
    const r = setup(
      w.transport,
      { reference: () => true, shoppingText: async () => "# List\n\n- [ ] 1 kg Mehl\n" },
      stores,
      { ref: true },
    );
    await r.fetcher.run();
    const others = w.log.filter((x) => x.host !== "www.aldi-nord.de");
    const reference = w.log.filter((x) => x.host === "www.aldi-nord.de");
    expect(others.length).toBeGreaterThan(0);
    expect(reference.length).toBeGreaterThan(0);
    expect(Math.min(...reference.map((x) => x.start))).toBeGreaterThanOrEqual(Math.max(...others.map((x) => x.end)));
    expect(
      r.fetcher
        .state()
        .entries?.map((e) => e.name)
        .slice(-1),
    ).toEqual(["Aldi Nord"]);
  });

  it("starts the seconds of the reference chain when it starts, not with the run (#393)", async () => {
    const stores = `${FRONT}${HEAD}| Kaufland | Kaufland | x | 50.95500, 6.96000 | DE1234 | auto |\n`;
    const w = watch();
    const r = setup(
      w.transport,
      { reference: () => true, shoppingText: async () => "# List\n\n- [ ] 1 kg Mehl\n" },
      stores,
      { ref: true },
    );
    const waiting: StoreProgress[] = [];
    r.fetcher.subscribe(() => {
      const row = r.fetcher.state().stores.find((s) => s.id === "aldi-nord");
      if (row?.step === "waiting") waiting.push(row);
    });
    await r.fetcher.run();
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting.every((s) => s.began === undefined)).toBe(true);
    expect(r.fetcher.state().stores.find((s) => s.id === "aldi-nord")?.began).toBeDefined();
  });

  it("counts the requests of each chain in the bar, with the seconds and the end of a chain that is done (#393)", async () => {
    const w = watch();
    const r = setup(w.transport);
    const snaps: StoreProgress[][] = [];
    r.fetcher.subscribe(() => snaps.push(r.fetcher.state().stores));
    await r.fetcher.run();
    const last = r.fetcher.state().stores;
    for (const s of last) {
      const host = s.id === "aldi-nord" ? "www.aldi-nord.de" : "prospekt.aldi-sued.de";
      const asked = w.log.filter((x) => x.host === host || (s.id === "aldi-sued" && x.host.endsWith("aldi-sued.de")));
      // every request sent has ended, and the count is the number of requests the chain really made
      expect(s.requests?.sent, s.id).toBe(s.requests?.done);
      expect(s.requests?.done, s.id).toBe(asked.length);
      expect(s.requests?.answers, s.id).toBe(asked.length);
      expect(s.began, s.id).toBeDefined();
      expect(s.until, s.id).toBeGreaterThanOrEqual(s.began!);
    }
    // while the run goes on the count only grows, never falls back, and the later part of a chain is known by its step
    for (const id of ["aldi-nord", "aldi-sued"]) {
      const done = snaps.map((x) => x.find((s) => s.id === id)?.requests?.done ?? 0);
      expect(done).toEqual([...done].sort((a, b) => a - b));
    }
    expect(snaps.some((x) => x.some((s) => s.step === "offers" && s.later !== undefined))).toBe(true);
  });

  it("tells the bar of a chain's total as soon as the chain knows it: Aldi Süd at its first hotspot file", async () => {
    const w = watch();
    let seen: StoreProgress | undefined;
    const spy: Transport = async (url) => {
      // the count of the bar is in the state when the request leaves, not only after the throttled call to the listeners
      if (url.includes("hotspots_data")) seen ??= r.fetcher.state().stores.find((s) => s.id === "aldi-sued");
      return w.transport(url);
    };
    const r = setup(spy);
    await r.fetcher.run();
    // the page, spreads.json and this file are sent; the one file is the whole flyer, more (next week's) is not counted
    expect(seen?.requests).toMatchObject({ sent: 3, total: 3, open: true });
  });
});
