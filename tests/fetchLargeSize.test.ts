// The size before the question and the phone, through the real PriceFetcher (ADR 0012 D13 "Checks before the download", "Go/no-go for mobile"):
// the first tap reads only small documents, names the size the flyer states (83 MB as well as 67 MB), a flyer without a size or over the cap is not
// offered, a flyer that is spent for today says so, and a phone or tablet is asked like a computer (an explicit tap, the question adds the word about memory).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { MAX_BINARY_BYTES } from "../src/chains/types";
import { parseStoresNote } from "../src/storesNote";
import { formatCatalog } from "../src/priceCatalogWrite";
import { header } from "./chains/lidlFixtures";
import { FLYER_SLUG, LIDL_ID, makeTimers, setup, STORES } from "./fetchLidlHarness";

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
      await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({
        kind: "size",
        mb,
        second: false,
        store: LIDL_ID,
        slug: FLYER_SLUG,
      });
      expect(r.asked.every((u) => u.includes("endpoints.leaflets.schwarz"))).toBe(true);
      expect(r.asked).toHaveLength(2);
      expect(r.downloads).toEqual([]);
      expect(r.reads).toEqual([]);
      expect(r.texts.get("Prices/Lidl.md")).toBeUndefined();
    }
  });
  it("a flyer JSON without fileSize is not offered and nothing is downloaded, not even by a run", async () => {
    const r = setup({ flyerSize: null });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "unsized" });
    expect(r.downloads).toEqual([]);
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toEqual([]);
    expect(r.reads).toEqual([]);
  });
  it("a flyer over the 100 MB cap is said before anything big is requested", async () => {
    const r = setup({ flyerSize: MAX_BINARY_BYTES + 1 });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "tooLarge" });
    expect(r.downloads).toEqual([]);
  });
  it("a flyer just under the cap is offered with its size", async () => {
    const r = setup({ flyerSize: MAX_BINARY_BYTES });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toMatchObject({ kind: "size", mb: 105 });
  });
  it("a flyer that arrived today is said to be spent before the question; after a transfer without a body the question names the second try", async () => {
    const r = setup({ flyerSize: 83_000_000, pages: () => [[header()]] });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "spent", why: "body" });
    const lost = setup({ flyerSize: 83_000_000, download: () => Promise.reject(new Error("lost")) });
    await lost.fetcher.run({ large: LIDL_ID });
    await expect(lost.fetcher.largeSize(LIDL_ID)).resolves.toEqual({
      kind: "size",
      mb: 83,
      second: true,
      store: LIDL_ID,
      slug: FLYER_SLUG,
    });
  });
  it("without a Lidl store there is no flyer to name", async () => {
    const r = setup({
      stores:
        "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n",
    });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "none" });
    expect(r.asked).toEqual([]);
  });
  it("a chain that still has a note per store of the beta says to switch first, before any request", async () => {
    const old = formatCatalog(
      { header: { chain: "lidl", market: "DE90001", sources: [], misses: [] }, offers: [], regular: [] },
      "Lidl Musterstadt",
      "en",
    );
    const r = setup({ notes: { "Prices/Lidl Musterstadt.md": old } });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "migrate" });
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
  });
  it("a failed read of the small documents is an error without a download", async () => {
    const r = setup({ host: { transport: () => Promise.reject(new Error("offline")) } });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "error" });
    expect(r.downloads).toEqual([]);
  });
  it("is busy while the store search holds the queue, and starts nothing", async () => {
    const r = setup();
    const gate = (r.fetcher as unknown as { gate: { acquire: (k: string) => (() => void) | null } }).gate;
    const release = gate.acquire("search");
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toEqual({ kind: "busy" });
    expect(r.asked).toEqual([]);
    release?.();
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toMatchObject({ kind: "size" });
  });
});

describe("a phone or tablet", () => {
  it("is asked like a computer: the size is read and named (the question then adds the word about memory)", async () => {
    const r = setup({ host: { mobile: true }, flyerSize: 83_000_000 });
    await expect(r.fetcher.largeSize(LIDL_ID)).resolves.toMatchObject({ kind: "size", mb: 83 });
    expect(r.fetcher.mobile).toBe(true);
    expect(r.downloads).toEqual([]);
  });
  it("downloads on an explicit tap (`large` with the store), as on a computer", async () => {
    const r = setup({ host: { mobile: true } });
    await r.fetcher.run({ large: LIDL_ID });
    expect(r.downloads).toHaveLength(1);
  });
  it("never by itself: an automatic run with `large` touches nothing, on a phone too", async () => {
    const r = setup({ host: { mobile: true } });
    await r.fetcher.run({ large: LIDL_ID, auto: true });
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
    expect(r.fetcher.state().entries).toBeNull();
  });
  it("a store that is unknown or no Lidl store is not run and not sized", async () => {
    const r = setup();
    await r.fetcher.run({ large: "nobody" });
    await r.fetcher.run({ large: parseStoresNote(STORES).stores[0].id });
    expect(r.asked).toEqual([]);
    expect(r.downloads).toEqual([]);
    await expect(r.fetcher.largeSize("nobody")).resolves.toEqual({ kind: "none" });
  });
});
