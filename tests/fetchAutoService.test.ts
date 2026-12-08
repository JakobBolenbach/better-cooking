// The automatic fetch over a fake vault and a fake transport (#238, ADR 0012 "When"): it starts from `auto()` only, honours the switch, the
// confirmation, the connection, the once-a-day rule per device and per note, the pause after a refusal, and the smaller regular budget.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("../src/fetchChainRun", async (original) => {
  const real = await original<typeof import("../src/fetchChainRun")>();
  return { ...real, runChain: vi.fn(real.runChain) };
});

import { summarizeRun } from "../src/fetchStatus";
import { PriceFetcher, type FetchHost } from "../src/fetchPricesService";
import { runChain } from "../src/fetchChainRun";
import { parseCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import { AUTO_REGULAR_BUDGET_BYTES, REGULAR_BUDGET_BYTES, type Transport } from "../src/priceFetch";
import { normalWeek } from "./chains/aldiNordFixtures";
import { marketList } from "./chains/pennyFixtures";
import { fakeVault } from "./vaultFake";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
const DAY = (d: number) => new Date(2026, 11, d, 9, 30);

function setup(
  over: {
    confirmed?: boolean;
    auto?: boolean;
    tries?: unknown;
    transport?: Transport;
    shopping?: string;
    stores?: string;
  } = {},
) {
  const v = fakeVault({ "Stores.md": over.stores ?? STORES });
  const catalogs = new PriceCatalogs({
    app: { vault: v.vault } as never,
    noteLang: () => "en",
    lists: { settle: async () => undefined, storesPath: () => "Stores.md" },
  });
  const asked: string[] = [];
  const device: Record<string, unknown> = {
    confirmed: over.confirmed ?? true,
    auto: over.auto ?? true,
    tries: over.tries,
  };
  const local = (key: string) => ({ load: () => device[key], save: (x: unknown) => void (device[key] = x) });
  let today = DAY(8); // Tuesday
  const host: FetchHost = {
    shoppingText: async () => over.shopping ?? "# List\n",
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: local("confirmed"),
    autoSwitch: local("auto"),
    autoTries: local("tries"),
    now: () => today,
    transport:
      over.transport ??
      (async (url) => {
        asked.push(url);
        const text = url.endsWith("/angebote.html") ? normalWeek() : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      }),
  };
  return { ...v, fetcher: new PriceFetcher(host), asked, device, setDay: (d: number) => void (today = DAY(d)) };
}

// The one-second pause per host is shared across runs (src/hostPace.ts); here it is not waited for.
beforeEach(() => void vi.stubGlobal("window", { setTimeout: (f: () => void) => setTimeout(f, 0), clearTimeout }));
afterEach(() => vi.unstubAllGlobals());

describe("auto()", () => {
  it("fetches the offers of a store that has none, and writes its note", async () => {
    const r = setup();
    await r.fetcher.auto();
    expect(r.asked.some((u) => u.endsWith("/angebote.html"))).toBe(true);
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeTruthy();
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord"]);
  });
  it("at most one try per store and day, also when the note has not arrived: the device remembers", async () => {
    const r = setup();
    await r.fetcher.auto();
    expect(r.device.tries).toEqual({ [Object.keys(r.device.tries as object)[0]]: "2026-12-08" });
    const first = r.asked.length;
    await r.fetcher.auto();
    expect(r.asked.length).toBe(first);
    // the note is gone (an unreadable or not yet synced note), the device's try of today still holds
    r.texts.delete("Prices/Aldi Nord.md");
    await r.fetcher.auto();
    expect(r.asked.length).toBe(first);
  });
  it("a try that finds nothing due shows nothing and records nothing", async () => {
    const r = setup();
    await r.fetcher.auto();
    const entries = r.fetcher.state().entries;
    r.device.tries = undefined;
    r.setDay(9); // the next day, the offers of this week are fresh
    await r.fetcher.auto();
    expect(r.fetcher.state().entries).toBe(entries);
    expect(r.device.tries).toBeUndefined();
    expect(r.fetcher.state().running).toBe(false);
  });
  it("needs the confirmation and the switch", async () => {
    for (const over of [{ confirmed: false }, { auto: false }]) {
      const r = setup(over);
      await r.fetcher.auto();
      expect(r.asked).toEqual([]);
    }
  });
  it("a device that confirmed before the box existed (no switch stored) fetches nothing by itself", async () => {
    const r = setup();
    delete r.device.auto;
    await r.fetcher.auto();
    expect(r.asked).toEqual([]);
  });
  it("offline: nothing is asked and nothing is recorded", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const r = setup();
    await r.fetcher.auto();
    expect(r.asked).toEqual([]);
    expect(r.device.tries).toBeUndefined();
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeUndefined();
  });
  it("after a refusal there is no automatic fetch for 7 days; the button still works", async () => {
    let refuse = true;
    const asked: string[] = [];
    const r = setup({
      transport: async (url) => {
        asked.push(url);
        if (refuse) return { status: 403, text: "no", headers: {}, bytes: 2 };
        const text = url.endsWith("/angebote.html") ? normalWeek() : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      },
    });
    await r.fetcher.auto();
    const note = parseCatalog(r.texts.get("Prices/Aldi Nord.md")!);
    expect(note.ok && note.catalog.header.attempt?.result).toBe("blocked");
    refuse = false;
    for (const d of [9, 10, 14]) {
      r.setDay(d);
      await r.fetcher.auto();
    }
    expect(asked).toHaveLength(1);
    r.setDay(15);
    await r.fetcher.auto();
    expect(asked.length).toBeGreaterThan(1);
    r.setDay(10);
    await r.fetcher.run();
    expect(r.texts.get("Prices/Aldi Nord.md")).toBeTruthy();
  });
  it("uses the smaller regular budget, the button the larger one", async () => {
    const shopping = "# List\n- [ ] Milch\n";
    const r = setup({ shopping });
    await r.fetcher.auto();
    const opt = (n: number) => vi.mocked(runChain).mock.calls[n][4];
    expect(opt(0).regularBudget).toBe(AUTO_REGULAR_BUDGET_BYTES);
    await r.fetcher.run({ force: true });
    expect(opt(1).regularBudget ?? REGULAR_BUDGET_BYTES).toBe(REGULAR_BUDGET_BYTES);
  });
  it("a run that is on is not started a second time", async () => {
    const r = setup();
    const first = r.fetcher.run();
    await r.fetcher.auto();
    await first;
    expect(r.asked.filter((u) => u.endsWith("/angebote.html"))).toHaveLength(1);
  });
});

describe("a tap while an automatic try reads the notes", () => {
  it("the tap goes first: the automatic try is dropped and the button's run happens (with the large budget)", async () => {
    const r = setup({ shopping: "# List\n- [ ] Milch\n" });
    vi.mocked(runChain).mockClear();
    const auto = r.fetcher.auto();
    const tap = r.fetcher.run({ force: true });
    await Promise.all([auto, tap]);
    expect(vi.mocked(runChain).mock.calls).toHaveLength(1);
    expect(vi.mocked(runChain).mock.calls[0][4].regularBudget).toBeUndefined();
    expect(r.asked.filter((u) => u.endsWith("/angebote.html"))).toHaveLength(1);
    expect(r.fetcher.state().running).toBe(false);
    expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi Nord"]);
    // the dropped automatic try did not use up the day of this device
    expect(r.device.tries).toBeUndefined();
  });
  it("a second automatic try in that time returns at once and does not take the tap's place", async () => {
    const r = setup({ shopping: "# List\n- [ ] Milch\n" });
    vi.mocked(runChain).mockClear();
    const first = r.fetcher.auto();
    const second = r.fetcher.auto();
    const tap = r.fetcher.run({ force: true });
    await Promise.all([first, second, tap]);
    expect(vi.mocked(runChain).mock.calls).toHaveLength(1);
    expect(vi.mocked(runChain).mock.calls[0][4].regularBudget).toBeUndefined();
    expect(r.fetcher.state().running).toBe(false);
  });
  it("two taps in that time start one run", async () => {
    const r = setup();
    const auto = r.fetcher.auto();
    await Promise.all([auto, r.fetcher.run(), r.fetcher.run({ force: true })]);
    expect(r.asked.filter((u) => u.endsWith("/angebote.html"))).toHaveLength(1);
  });
});

describe("a Penny market that is not in the chain's list any more", () => {
  const LIST = marketList([{ id: "100001", street: "Weg 1", zip: "50667", city: "Köln", region: "12A-03-45" }]);
  const stores =
    "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555555 · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n";
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());

  it("is recorded as an attempt: the list is read at most once per note and day, also from another device", async () => {
    const asked: string[] = [];
    const r = setup({
      stores,
      transport: async (url) => {
        asked.push(url);
        const text = url.endsWith("/.rest/market") ? LIST : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      },
    });
    const lists = () => asked.filter((u) => u.endsWith("/.rest/market")).length;
    await r.fetcher.auto();
    expect(lists()).toBe(1);
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "marketGone" });
    const note = parseCatalog(r.texts.get("Prices/Penny.md")!);
    expect(note.ok && note.catalog.header.attempt).toEqual({ day: "2026-12-08", result: "unlisted" });
    // another device (no try of its own) on the same day
    r.device.tries = undefined;
    await r.fetcher.auto();
    expect(lists()).toBe(1);
    // after the pause of 7 days: one more try, and again only one
    r.setDay(15);
    await r.fetcher.auto();
    r.device.tries = undefined;
    await r.fetcher.auto();
    expect(lists()).toBe(2);
  });
  it("three days in a row read the market list once: the automatic fetch is paused for 7 days, as after a refusal", async () => {
    const asked: string[] = [];
    const r = setup({
      stores,
      transport: async (url) => {
        asked.push(url);
        const text = url.endsWith("/.rest/market") ? LIST : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      },
    });
    const lists = () => asked.filter((u) => u.endsWith("/.rest/market")).length;
    for (const d of [8, 9, 10]) {
      r.setDay(d);
      r.device.tries = undefined;
      await r.fetcher.auto();
    }
    expect(lists()).toBe(1);
    r.setDay(14);
    await r.fetcher.auto();
    expect(lists()).toBe(1);
    r.setDay(15);
    await r.fetcher.auto();
    expect(lists()).toBe(2);
  });
  it("plain taps on three days read the list once (the pause skips the market); only Fetch again reads it", async () => {
    const asked: string[] = [];
    const r = setup({
      stores,
      transport: async (url) => {
        asked.push(url);
        const text = url.endsWith("/.rest/market") ? LIST : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      },
    });
    const lists = () => asked.filter((u) => u.endsWith("/.rest/market")).length;
    for (const d of [8, 9, 10]) {
      r.setDay(d);
      await r.fetcher.run();
      expect(r.fetcher.state().entries?.[0]).toMatchObject({ skipped: "marketGone" });
    }
    expect(lists()).toBe(1);
    r.setDay(11);
    await r.fetcher.run({ force: true });
    expect(lists()).toBe(2);
    r.setDay(12);
    await r.fetcher.run();
    expect(lists()).toBe(2);
  });
  it("a label without a postcode is looked up by its id like any other (it is not skipped for that)", async () => {
    const asked: string[] = [];
    const r = setup({
      stores: "# Stores\n\n## Penny\n- Chain: penny\n- Market: 555555 · Penny, Weg 9\n- Region: 12A-03-45\n",
      transport: async (url) => {
        asked.push(url);
        const text = url.endsWith("/.rest/market") ? LIST : "";
        return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
      },
    });
    await r.fetcher.run();
    expect(asked.filter((u) => u.endsWith("/.rest/market"))).toHaveLength(1);
    expect(r.fetcher.state().entries?.[0]).toMatchObject({ name: "Penny", skipped: "marketGone" });
  });
  it("is told as its own line, not as 'no market chosen yet'", async () => {
    const r = setup({ stores, transport: async () => ({ status: 200, text: LIST, headers: {}, bytes: LIST.length }) });
    await r.fetcher.run();
    expect(summarizeRun(r.fetcher.state().entries!, "en")).toContain("its markets are no longer listed, skipped");
  });
});

describe("the notice", () => {
  it("confirm(true) confirms and switches the automatic fetch on, confirm(false) leaves it off", () => {
    const r = setup({ confirmed: false, auto: false });
    r.fetcher.confirm(true);
    expect(r.fetcher.confirmed() && r.fetcher.autoOn()).toBe(true);
    r.fetcher.setAuto(false);
    expect(r.fetcher.autoOn()).toBe(false);
    r.fetcher.confirm(false);
    expect(r.fetcher.autoOn()).toBe(false);
  });
});
