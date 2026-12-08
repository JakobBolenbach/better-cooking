// The plugin's implementation of the near API (#330): it delegates, keeps the notice per device and never throws on a broken device store.
import { describe, expect, it, vi } from "vitest";
import { edeka } from "../src/chains/edeka";
import { rewe } from "../src/chains/rewe";
import { nearApi } from "../src/nearService";

const host = (over: Partial<Parameters<typeof nearApi>[0]> = {}) => {
  let stored: unknown;
  const searcher = {
    geocode: vi.fn(() => Promise.resolve({ status: "none" as const, candidates: [] })),
    search: vi.fn(() => Promise.resolve({ status: "done" as const, reports: [], requests: 0, bytes: 0 })),
    cancel: vi.fn(),
  };
  const stores = { setPlace: vi.fn(() => Promise.resolve({ written: true })) };
  const finder = { search: vi.fn(() => Promise.resolve([])), cancel: vi.fn() };
  return {
    searcher,
    stores,
    finder,
    h: {
      searcher,
      finder,
      stores,
      confirmation: { load: () => stored, save: (v: unknown) => void (stored = v) },
      enabled: () => true,
      version: "1.2.0",
      fetchTile: vi.fn(),
      ...over,
    },
  };
};

describe("nearApi", () => {
  it("hands geocode, search, cancel and setPlace to the services", async () => {
    const { h, searcher, stores } = host();
    const api = nearApi(h);
    await api.geocode("50667 Köln");
    await api.search({ home: { lat: 50.94, lng: 6.96 }, radius: 15, chains: ["penny"] }, () => undefined);
    api.cancel();
    await api.setPlace({ radius: 10 });
    expect(searcher.geocode).toHaveBeenCalledWith("50667 Köln");
    expect(searcher.search).toHaveBeenCalledTimes(1);
    expect(searcher.cancel).toHaveBeenCalledTimes(1);
    expect(stores.setPlace).toHaveBeenCalledWith({ radius: 10 });
  });
  it("asks the market search of EDEKA for the typed text through the finder, and cancels it with the search", async () => {
    const { h, finder, searcher } = host();
    const answer = { chain: edeka, status: "found" as const, markets: [] };
    finder.search.mockResolvedValueOnce([answer] as never);
    const api = nearApi(h);
    expect(await api.findEdeka("50667 Köln")).toBe(answer);
    expect(finder.search).toHaveBeenCalledWith({ zip: "50667", town: "Köln" }, [edeka], expect.any(Function));
    expect((await api.findEdeka("x")).status).toBe("error");
    api.cancel();
    expect(finder.cancel).toHaveBeenCalledTimes(1);
    expect(searcher.cancel).toHaveBeenCalledTimes(1);
  });
  it("asks the market selection of REWE for the typed postcode through the finder", async () => {
    const { h, finder } = host();
    const answer = { chain: rewe, status: "found" as const, markets: [] };
    finder.search.mockResolvedValueOnce([answer] as never);
    const api = nearApi(h);
    expect(await api.findRewe("10115")).toBe(answer);
    expect(finder.search).toHaveBeenCalledWith({ zip: "10115" }, [rewe], expect.any(Function));
    expect((await api.findRewe("x")).chain).toBe(rewe);
  });
  it("shows the notice until it was confirmed on this device", () => {
    const api = nearApi(host().h);
    expect(api.confirmed()).toBe(false);
    api.confirm();
    expect(api.confirmed()).toBe(true);
  });
  it("treats a device store that throws as not confirmed and never throws", () => {
    const api = nearApi(
      host({
        confirmation: {
          load: () => {
            throw new Error("blocked");
          },
          save: () => {
            throw new Error("blocked");
          },
        },
      }).h,
    );
    expect(api.confirmed()).toBe(false);
    expect(() => api.confirm()).not.toThrow();
  });
  it("gives the map the plugin's version and the tile transport", () => {
    const { h } = host();
    const api = nearApi(h);
    expect(api.tiles.version).toBe("1.2.0");
    void api.tiles.fetch("https://tile.openstreetmap.org/1/1/1.png", {});
    expect(h.fetchTile).toHaveBeenCalledTimes(1);
  });
});
