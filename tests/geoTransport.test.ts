// The real transport of the geo requests (#325): the plugin's User-Agent goes to Overpass only, Photon gets Obsidian's default.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { url: string; headers?: Record<string, string> }[] = [];
vi.mock("obsidian", () => ({
  requestUrl: async (r: { url: string; headers?: Record<string, string> }) => {
    sent.push(r);
    return {
      status: 200,
      headers: { "Content-Type": "application/json" },
      text: "{}",
      arrayBuffer: new ArrayBuffer(2),
    };
  },
}));

import { obsidianGeoTransport } from "../src/geoTransport";

beforeEach(() => void (sent.length = 0));

describe("obsidianGeoTransport", () => {
  it("sends the honest User-Agent to Overpass and no header to Photon", async () => {
    const t = obsidianGeoTransport("1.2.0");
    await t("https://overpass-api.de/api/interpreter?data=x");
    await t("https://photon.komoot.io/api/?q=x");
    expect(sent[0].headers).toEqual({
      "User-Agent": "BetterCooking/1.2.0 (Obsidian plugin; +https://github.com/JakobBolenbach/better-cooking)",
    });
    expect(sent[1].headers).toEqual({});
  });
  it("returns the status, lower-case headers, the text and the size", async () => {
    expect(await obsidianGeoTransport("1")("https://photon.komoot.io/api/?q=x")).toEqual({
      status: 200,
      headers: { "content-type": "application/json" },
      text: "{}",
      bytes: 2,
    });
  });
});
