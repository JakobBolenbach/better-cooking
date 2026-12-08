// The experimental price comparison (ADR 0020): off by default, and while it is off no service sends a request or fetches, whoever calls.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import type { ChainSource } from "../src/chains/types";
import { PriceFetcher } from "../src/fetchPricesService";
import { StoreFinder } from "../src/findStoresService";
import { FetchFailure } from "../src/chains/types";
import { createPriceGet } from "../src/priceFetch";
import { fakeStore } from "./settingsStoreFake";
import { gatedTileFetch, onlyWithPlan, pageAllowed, priceComparisonOn } from "../src/priceSwitch";
import { RadiusSearcher } from "../src/radiusService";
import { RequestGate } from "../src/requestGate";
import { DEFAULTS } from "../src/settings";
import { HOME, instantClock } from "./radiusFixtures";

describe("the setting", () => {
  it("is off by default, and only a saved true is on", () => {
    expect(DEFAULTS.shopExperimental).toBe(false);
    expect(priceComparisonOn(DEFAULTS)).toBe(false);
    expect(priceComparisonOn({})).toBe(false);
    expect(priceComparisonOn({ shopExperimental: "true" as never })).toBe(false);
    expect(priceComparisonOn({ shopExperimental: true })).toBe(true);
  });
  it("sends the view from the price pages to the shopping list while it is off", () => {
    for (const page of ["stores", "shopPlan"]) {
      expect(pageAllowed(page, false)).toBe("shopping");
      expect(pageAllowed(page, true)).toBe(page);
    }
    expect(pageAllowed("cards", false)).toBe("cards");
    expect(pageAllowed("receiptHistory", false)).toBe("receiptHistory");
  });
});

describe("while it is off", () => {
  const fetcher = (on: boolean) => {
    const transport = vi.fn(async () => ({ status: 200, text: "", headers: {}, bytes: 0 }));
    const shoppingText = vi.fn(async () => "# List\n");
    const storesText = vi.fn(async () => "");
    const f = new PriceFetcher({
      shoppingText,
      storesText,
      enabled: () => on,
      catalogs: { readTexts: async () => ({}), readOld: async () => [], update: async () => "written" } as never,
      confirmation: { load: () => true, save: () => undefined },
      autoSwitch: { load: () => true, save: () => undefined },
      transport,
    });
    return { f, transport, shoppingText, storesText };
  };
  it("a fetch, an automatic try and the size question read nothing and ask nothing", async () => {
    const { f, transport, shoppingText, storesText } = fetcher(false);
    await f.run();
    await f.auto();
    expect(await f.largeSize("lidl")).toEqual({ kind: "none" });
    expect(shoppingText).not.toHaveBeenCalled();
    expect(storesText).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
    expect(f.state().running).toBe(false);
  });
  it("the same calls do start with it on", async () => {
    const { f, shoppingText } = fetcher(true);
    await f.run();
    expect(shoppingText).toHaveBeenCalled();
  });

  it("the place search and the radius search ask neither Photon, Overpass nor a chain", async () => {
    const geo = vi.fn(async () => ({ status: 200, text: "{}", headers: {}, bytes: 2 }));
    const chains = vi.fn(async () => ({ status: 200, text: "", headers: {}, bytes: 0 }));
    const s = new RadiusSearcher({
      version: "1.3.0",
      enabled: () => false,
      gate: new RequestGate(),
      clock: instantClock(),
      transport: chains,
      geoTransport: geo,
      stores: { stops: async () => ({ stops: [], invalid: [] }), mergeSearch: vi.fn() as never },
    });
    expect((await s.geocode("50667 Köln")).status).toBe("failed");
    expect((await s.search({ home: HOME, radius: 15, chains: ["lidl"] })).status).toBe("cancelled");
    expect(geo).not.toHaveBeenCalled();
    expect(chains).not.toHaveBeenCalled();
  });

  it("the market search asks no chain", async () => {
    const find = vi.fn(async () => ({ markets: [] }));
    const chain = { id: "penny", name: "Penny", findMarkets: find } as unknown as ChainSource;
    const off = await new StoreFinder(undefined, undefined, undefined, () => false).search(
      { zip: "1" },
      [chain],
      () => {},
    );
    expect(off.map((r) => r.status)).toEqual(["cancelled"]);
    expect(find).not.toHaveBeenCalled();
  });

  it("the map's tile transport sends nothing", async () => {
    const real = vi.fn(async () => ({ status: 200, headers: {}, body: new ArrayBuffer(0) }));
    let on = false;
    const fetch = gatedTileFetch(real, () => on);
    await expect(fetch("https://tile.openstreetmap.org/1/1/1.png", {})).rejects.toThrow();
    expect(real).not.toHaveBeenCalled();
    on = true;
    await fetch("https://tile.openstreetmap.org/1/1/1.png", {});
    expect(real).toHaveBeenCalledTimes(1);
  });
});

describe("switched off while a run is on", () => {
  it("the next request of a guarded fetch that began while it was on is refused, and nothing is sent", async () => {
    let on = true;
    const gate = new RequestGate(() => on);
    const transport = vi.fn(async () => ({ status: 200, text: "ok", headers: {}, bytes: 2 }));
    const get = createPriceGet(
      { hosts: ["www.example.com"], maxBytes: 1000 },
      { transport, pace: gate.pace, clock: instantClock() },
    );
    await get.get("https://www.example.com/a");
    on = false;
    await expect(get.get("https://www.example.com/b")).rejects.toMatchObject({ kind: "cancelled" });
    await expect(get.get("https://www.example.com/b")).rejects.toBeInstanceOf(FetchFailure);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});

describe("onlyWithPlan", () => {
  it("keeps a visibility the setting already had: both must hold", () => {
    const base = { id: "x", category: "shopping", name: "setShopMax", keys: [], type: "custom" } as never;
    const spec = onlyWithPlan({ ...(base as object), visible: () => false } as never);
    expect(spec.visible?.(fakeStore({ shopExperimental: true }))).toBe(false);
    const plain = onlyWithPlan(base);
    expect(plain.visible?.(fakeStore({ shopExperimental: true }))).toBe(true);
    expect(plain.visible?.(fakeStore())).toBe(false);
  });
});
