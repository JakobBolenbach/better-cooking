// The size before the question and the phone guard, through the real PriceFetcher (ADR 0012 D13 "Checks before the download", "Go/no-go for mobile"):
// the first tap reads only small documents, names the size the flyer states (83 MB as well as 67 MB), a flyer without a size or over the cap is not
// offered, a flyer that is spent for today says so, and on a phone or tablet nothing is requested at all, by the size read or by a run.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { MAX_BINARY_BYTES } from "../src/chains/types";
import { makeTimers, setup } from "./fetchLidlHarness";

const timers = makeTimers();
beforeAll(() => vi.stubGlobal("window", timers.window));
afterAll(() => vi.unstubAllGlobals());
beforeEach(timers.reset);

describe("the size before the question", () => {
  it("reads only the overview and the flyer JSON, and names the size the flyer states in whole MB", async () => {
    for (const [bytes, mb] of [
      [83_000_000, 83],
      [69_544_761, 70],
      [67_400_000, 67],
    ] as const) {
      const r = setup({ flyerSize: bytes });
      await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "size", mb, second: false });
      expect(r.asked.every((u) => u.includes("endpoints.leaflets.schwarz"))).toBe(true);
      expect(r.asked).toHaveLength(2);
      expect(r.downloads).toEqual([]);
      expect(r.reads).toEqual([]);
      expect(r.texts.get("Prices/Lidl Musterstadt.md")).toBeUndefined();
    }
  });
  it("a flyer JSON without fileSize is not offered and nothing is downloaded, not even by a run", async () => {
    const r = setup({ flyerSize: null });
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "unsized" });
    expect(r.downloads).toEqual([]);
    await r.fetcher.run({ large: true });
    expect(r.downloads).toEqual([]);
    expect(r.reads).toEqual([]);
  });
  it("a flyer over the 100 MB cap is said before anything big is requested", async () => {
    const r = setup({ flyerSize: MAX_BINARY_BYTES + 1 });
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "tooLarge" });
    expect(r.downloads).toEqual([]);
  });
  it("a flyer just under the cap is offered with its size", async () => {
    const r = setup({ flyerSize: MAX_BINARY_BYTES });
    await expect(r.fetcher.largeSize()).resolves.toMatchObject({ kind: "size", mb: 105 });
  });
  it("a flyer that arrived today is said to be spent before the question; after a transfer without a body the question names the second try", async () => {
    const r = setup({ flyerSize: 83_000_000 });
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "spent", why: "body" });
    const lost = setup({ flyerSize: 83_000_000, download: () => Promise.reject(new Error("lost")) });
    await lost.fetcher.run({ large: true });
    await expect(lost.fetcher.largeSize()).resolves.toEqual({ kind: "size", mb: 83, second: true });
  });
  it("without a Lidl store there is no flyer to name", async () => {
    const r = setup({ stores: "# Stores\n\n## Aldi\n- Chain: aldi-nord\n" });
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "none" });
    expect(r.asked).toEqual([]);
  });
  it("a failed read of the small documents is an error without a download", async () => {
    const r = setup({ host: { transport: () => Promise.reject(new Error("offline")) } });
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "error" });
    expect(r.downloads).toEqual([]);
  });
  it("is busy while the store search holds the queue, and starts nothing", async () => {
    const r = setup();
    const gate = (r.fetcher as unknown as { gate: { acquire: (k: string) => (() => void) | null } }).gate;
    const release = gate.acquire("search");
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "busy" });
    expect(r.asked).toEqual([]);
    release?.();
    await expect(r.fetcher.largeSize()).resolves.toMatchObject({ kind: "size" });
  });
});

describe("a phone or tablet", () => {
  it("is told 'desktop only' and nothing is requested", async () => {
    const r = setup({ host: { mobile: true } });
    await expect(r.fetcher.largeSize()).resolves.toEqual({ kind: "desktopOnly" });
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
  });
  it("`run({ large: true })` loads nothing, shows no run and writes no note, whoever calls it", async () => {
    const r = setup({ host: { mobile: true } });
    await r.fetcher.run({ large: true });
    await r.fetcher.run({ large: true, force: true });
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
    expect(r.reads).toEqual([]);
    expect(r.fetcher.state().entries).toBeNull();
    expect(r.texts.get("Prices/Lidl Musterstadt.md")).toBeUndefined();
  });
  it("the same call on a computer does download", async () => {
    const r = setup();
    await r.fetcher.run({ large: true });
    expect(r.downloads).toHaveLength(1);
  });
});
