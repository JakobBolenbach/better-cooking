// The budget of the one big download and the late body, through the real PriceFetcher (ADR 0012 D13, "Budget, one rule", "The late body"): one body per
// file and day, a transfer without a body repeated once, a refusal and a body over the cap never repeated the same day, a slow transfer waited for
// until 600 s after it started and parsed by the run that is still open, a body that comes later discarded, and a second tap that says to wait and starts nothing.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import type { BinaryResponse } from "../src/chains/types";
import { summarizeRun } from "../src/fetchStatus";
import { BINARY_MAX_RESPONSE_BYTES } from "../src/priceFetch";
import { LIDL_ID, MARK, makeTimers, setup, STORES } from "./fetchLidlHarness";

const NOTE = "Prices/Lidl Musterstadt.md";
const LATER = new Date(2026, 11, 3, 9, 30);

const pdf = (status = 200, bytes?: number): BinaryResponse => {
  const data = new ArrayBuffer(64);
  new Uint8Array(data).fill(MARK);
  new Uint8Array(data).set(new TextEncoder().encode("%PDF-1.7"));
  return { status, headers: { "content-type": "application/pdf" }, data, bytes: bytes ?? data.byteLength };
};

/** A download that the test ends: `resolve` gives the body, `reject` loses the connection. */
function pending() {
  let resolve: (r: BinaryResponse) => void = () => undefined;
  let reject: (e: unknown) => void = () => undefined;
  const promise = new Promise<BinaryResponse>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

const line = (r: ReturnType<typeof setup>, lang: "en" | "de" = "en"): string =>
  summarizeRun(r.fetcher.state().entries!, lang);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("the budget of the day for the flyer", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(timers.reset);

  it("repeats a transfer that ended without a body once, names the second download in the question, and stops after the second", async () => {
    const r = setup({ download: () => Promise.reject(new Error("lost")) });
    expect(r.fetcher.largeRepeat()).toBe(false);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(r.fetcher.largeRepeat()).toBe(true);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(2);
    expect(r.fetcher.largeRepeat()).toBe(false);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(2);
    expect(line(r)).toMatch(/the connection was lost twice.*not asked again today/);
    expect(line(r, "de")).toContain("brach beim Laden des Prospekts zweimal ab");
    // the next day starts anew
    r.setNow(LATER);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(3);
  });

  it("a repeat that gets the body ends the matter: no third download that day", async () => {
    let n = 0;
    const r = setup({ download: () => (++n === 1 ? Promise.reject(new Error("lost")) : Promise.resolve(pdf())) });
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(2);
    expect(r.texts.get(NOTE)).toContain("flyer:");
    // the store is current now: neither a tap nor a forced one downloads again
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(2);
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "current" });
  });

  it("never repeats a refusal the same day, and says so", async () => {
    const r = setup({ download: () => Promise.resolve(pdf(403)) });
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID, force: true });
    expect(r.downloads).toHaveLength(1);
    expect(line(r)).toMatch(/Lidl's server refused the download.*not asked again today/);
    expect(line(r, "de")).toContain("hat den Download abgelehnt");
    expect(r.fetcher.largeRepeat()).toBe(false);
  });

  it("never repeats a body over the size cap the same day, and says so", async () => {
    const r = setup({ download: () => Promise.resolve(pdf(200, BINARY_MAX_RESPONSE_BYTES + 1)) });
    await r.fetcher.run({ large: LIDL_ID });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(line(r)).toMatch(/over the size limit.*not asked again today/);
  });

  it("keeps the budget on this device between sessions of the same day only", async () => {
    const r = setup({ download: () => Promise.reject(new Error("lost")) });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.tries()).toMatchObject({
      [Object.keys(r.tries() as object)[0]]: { day: "2026-12-02", transfers: 1, ended: "none" },
    });
    const second = setup({ host: { largeTries: { load: () => r.tries(), save: () => undefined } } });
    expect(second.fetcher.largeRepeat()).toBe(true);
    second.setNow(LATER);
    expect(second.fetcher.largeRepeat()).toBe(false);
  });
});

describe("a slow transfer and the late body", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(timers.reset);

  it("is slow after 180 s (the bar says so, the seconds go on) and the open run parses a body that arrives before 600 s", async () => {
    const d = pending();
    const r = setup({ download: () => d.promise });
    const run = r.fetcher.run({ large: LIDL_ID });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    const since = r.states.find((s) => s.step === "flyer")?.since;
    expect(timers.live()).toEqual(expect.arrayContaining([180_000, 600_000]));
    timers.fire(180_000);
    expect(r.fetcher.state().stores[0].step).toBe("late");
    expect(r.states.find((s) => s.step === "late")?.since).toBe(since);
    expect(r.fetcher.state().running).toBe(true);
    d.resolve(pdf());
    await run;
    expect(r.reads).toHaveLength(1);
    expect(r.texts.get(NOTE)).toContain("flyer:");
    expect(line(r)).toBe("Lidl Musterstadt: 6 offers ✓");
  });

  it("ends the run 600 s after the request started, writes nothing, and discards a body that comes later; that body is the day's body", async () => {
    const d = pending();
    const r = setup({ download: () => d.promise });
    const run = r.fetcher.run({ large: LIDL_ID });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    timers.fire(600_000);
    await run;
    expect(r.fetcher.state().running).toBe(false);
    expect(r.texts.get(NOTE) ?? "").not.toContain("flyer:");
    d.resolve(pdf());
    await flush();
    await flush();
    // nothing was parsed or written for the late body
    expect(r.reads).toEqual([]);
    expect(r.texts.get(NOTE) ?? "").not.toContain("flyer:");
    // a new tap does not download a second time that day
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(line(r)).toMatch(/arrived today already .*its offers were not taken over/);
    // tomorrow is a new day
    r.setNow(LATER);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(2);
  });

  it("a second tap while the transfer still holds the host says to wait and starts nothing; when it ended without a body one repeat is allowed", async () => {
    const d = pending();
    let n = 0;
    const r = setup({ download: () => (++n === 1 ? d.promise : Promise.resolve(pdf())) });
    const run = r.fetcher.run({ large: LIDL_ID });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    timers.fire(600_000);
    await run;
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    expect(line(r)).toContain("the first download is still running, please wait");
    expect(line(r, "de")).toContain("Der erste Download läuft noch, bitte warten");
    d.reject(new Error("lost"));
    await flush();
    await flush();
    expect(r.fetcher.largeRepeat()).toBe(true);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(2);
    expect(r.texts.get(NOTE)).toContain("flyer:");
  });

  it("a cancel discards a body that arrives later: nothing is parsed or written", async () => {
    const d = pending();
    const r = setup({ download: () => d.promise });
    const run = r.fetcher.run({ large: LIDL_ID });
    await vi.waitFor(() => expect(r.downloads).toHaveLength(1));
    r.fetcher.cancel();
    await run;
    d.resolve(pdf());
    await flush();
    await flush();
    expect(r.reads).toEqual([]);
    expect(r.texts.get(NOTE)).toBeUndefined();
  });
});

describe("the automatic fetch never touches Lidl", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(timers.reset);

  // The real entry point of the automatic fetch (`auto()`, as the plan's button calls it): the switch of the device on, the notice confirmed.
  for (const mobile of [true, false])
    it(`asks no leaflets host and downloads nothing, on ${mobile ? "mobile" : "desktop"}, and writes no note for the Lidl store`, async () => {
      const r = setup({
        shopping: "# List\n\n- [ ] 1 kg Orangen\n",
        host: { mobile, autoSwitch: { load: () => true, save: () => undefined } },
      });
      expect(r.fetcher.autoOn()).toBe(true);
      await r.fetcher.auto();
      // the automatic try ran for the other store (it had something due) ...
      expect(r.asked.length).toBeGreaterThan(0);
      expect(r.fetcher.state().entries?.map((e) => e.name)).toEqual(["Aldi"]);
      // ... and never for Lidl
      expect(r.asked.some((u) => /leaflets|lidl/.test(u))).toBe(false);
      expect(r.downloads).toEqual([]);
      expect(r.reads).toEqual([]);
      expect(r.texts.get(NOTE)).toBeUndefined();
      expect(r.tries()).toBeUndefined();
    });

  it("a run that asks for the flyer is not an automatic one: `auto` and `large` together touch nothing, on a computer too", async () => {
    const r = setup({ host: { autoSwitch: { load: () => true, save: () => undefined } } });
    await r.fetcher.run({ auto: true, large: LIDL_ID });
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
    expect(r.fetcher.state().entries).toBeNull();
  });

  it("also with only a Lidl store: nothing is due for the automatic try, so nothing runs at all", async () => {
    const only = STORES.replace("## Aldi\n- Chain: aldi-nord\n\n", "");
    const r = setup({ stores: only, host: { autoSwitch: { load: () => true, save: () => undefined } } });
    await r.fetcher.auto();
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
    expect(r.fetcher.state().entries).toBeNull();
  });
});
