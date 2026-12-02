import { describe, expect, it } from "vitest";
import { searchHosts } from "../src/nearHosts";

const flat = (ids: Parameters<typeof searchHosts>[0]) => searchHosts(ids).flatMap((h) => h.hosts);

describe("servers of a store search", () => {
  it("names the index lists when only Kaufland is ticked", () => {
    const hosts = flat(["kaufland"]);
    expect(hosts).toEqual(
      expect.arrayContaining(["www.penny.de", "www.aldi-nord.de", "www.fristo.de", "filiale.kaufland.de"]),
    );
    expect(hosts).not.toContain("overpass-api.de");
    expect(hosts).not.toContain("photon.komoot.io");
  });
  it("names Overpass only with Aldi Süd and Photon only with Globus", () => {
    expect(flat(["aldi-sued"])).toEqual(["overpass-api.de"]);
    expect(flat(["globus"])).toEqual(
      expect.arrayContaining(["www.globus.de", "produkte.globus.de", "photon.komoot.io", "www.penny.de"]),
    );
  });
  it("names no flyer hosts of the price fetch for Lidl", () => {
    const hosts = flat(["lidl"]);
    expect(hosts).toContain("www.lidl.de");
    expect(hosts).not.toContain("endpoints.leaflets.schwarz");
  });
  it("lists a lone list chain once and nothing else", () => {
    expect(flat(["penny"])).toEqual(["www.penny.de"]);
    expect(flat([])).toEqual([]);
  });
});
