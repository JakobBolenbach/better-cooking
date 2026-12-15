// The reading side of the radius search (#325): the session cache, the byte budget of a search, a cut Kaufland reading.
import { describe, expect, it } from "vitest";
import { FetchFailure, type Market } from "../src/chains/types";
import type { Stop } from "../src/stops";
import { CACHE_MS, RadiusCache } from "../src/radiusCache";
import { RadiusReader, type ReadContext } from "../src/radiusRead";
import { TOTAL_BYTES } from "../src/radiusSearch";
import { chainGet } from "../src/fetchChainRun";
import { createGeoGet } from "../src/geoGet";
import { CHAINS } from "../src/chains";
import { searchHosts } from "../src/nearHosts";
import { HOME, instantClock, pages, photonAddress, recorder } from "./radiusFixtures";

const m = (id: string): Market => ({ chain: "penny", id, label: id, zip: "50667" });

describe("RadiusCache", () => {
  it("keeps lists, Kaufland files and pins, and forgets lists, files and pins after 30 minutes", () => {
    let now = 0;
    const c = new RadiusCache(() => now);
    c.setList("penny", [m("1")]);
    c.setSitemap([{ id: "DE1", slug: "x" }]);
    c.setStore("DE1", m("DE1"));
    c.setStore("DE2", null);
    c.setPin("a/b", { lat: 50, lng: 7 });
    c.setPin("c/d", null);
    expect(c.list("penny")).toHaveLength(1);
    expect(c.store("DE2")).toBeNull();
    expect(c.store("DE3")).toBeUndefined();
    expect(c.allLists()).toHaveLength(1);
    now = CACHE_MS - 1;
    expect(c.list("penny")).toBeDefined();
    expect(c.pin("a/b")).toEqual({ lat: 50, lng: 7 });
    expect(c.pin("c/d")).toBeNull();
    now = CACHE_MS;
    expect(c.list("penny")).toBeUndefined();
    expect(c.sitemap()).toBeUndefined();
    expect(c.store("DE1")).toBeUndefined();
    expect(c.allLists()).toEqual([]);
    // A pin and a miss (null) are forgotten like the rest.
    expect(c.pin("a/b")).toBeUndefined();
    expect(c.pin("c/d")).toBeUndefined();
  });
});

function ctx(over: Partial<ReadContext> & { bytes?: () => number } = {}) {
  const r = recorder({ ...pages(), "https://photon.komoot.io/*": photonAddress(50.9361, 6.8582) });
  const clock = instantClock();
  const gets = new Map<string, ReturnType<typeof chainGet>>();
  const photon = createGeoGet(r.transport, undefined, clock);
  const overpass = createGeoGet(r.transport, undefined, clock);
  const context: ReadContext = {
    home: HOME,
    radius: 15,
    ticked: ["penny"],
    place: { postcode: "50667", text: "50667 Köln" },
    known: [],
    rows: [],
    getFor: (id) => {
      if (!gets.has(id))
        gets.set(
          id,
          chainGet(
            CHAINS.find((c) => c.id === id)!,
            r.transport,
            undefined,
            undefined,
            clock,
          ),
        );
      return gets.get(id)!;
    },
    photon,
    overpass,
    cache: new RadiusCache(),
    bytes: () => 0,
    step: () => undefined,
    stopped: () => false,
    ...over,
  };
  return { context, r };
}

describe("RadiusReader", () => {
  it("stops reading lists when the search's bytes are spent: the chain fails with `limit`, nothing more is requested", async () => {
    const { context, r } = ctx({ ticked: ["penny", "aldi-nord"], bytes: () => TOTAL_BYTES });
    const reads = await new RadiusReader(context).run();
    expect([...reads].map(([id, read]) => [id, read.error])).toEqual([
      ["aldi-nord", "limit"],
      ["penny", "limit"],
    ]);
    expect(r.calls).toEqual([]);
  });
  it("reads a list once per run even when two chains need it as an index, and remembers a failure", async () => {
    const { context, r } = ctx({ ticked: ["kaufland", "globus", "penny"] });
    r.set("https://www.penny.de/*", new Error("offline"));
    await new RadiusReader(context).run();
    expect(r.calls.filter((u) => u.includes("penny.de"))).toHaveLength(1);
  });
  it("a list chain says which unplaced rows its whole list does not hold (#633)", async () => {
    const row = (id: string): Stop => ({
      chain: "Penny",
      chainId: "penny",
      name: "Penny",
      address: "",
      id,
      use: "yes",
    });
    const { context } = ctx({ rows: [row("100001"), row("999999"), { ...row("100002"), lat: 50.9, lng: 6.9 }] });
    const read = (await new RadiusReader(context).run()).get("penny")!;
    expect(read.absent).toEqual(["999999"]);
  });
  it("a Kaufland reading cut by the request limit keeps what it has, asks only the rest next time and is not 'searched'", async () => {
    const { context, r } = ctx({ ticked: ["kaufland"] });
    const get = context.getFor("kaufland");
    let n = 0;
    const limited: typeof get.get = async (url, o) => {
      if (url.includes("klstorebygeo") && n++ >= 1) throw new FetchFailure("limit", "request limit");
      return get.get(url, o);
    };
    const cut = new RadiusReader({
      ...context,
      getFor: (id) => (id === "kaufland" ? { ...get, get: limited } : context.getFor(id)),
    });
    const first = (await cut.run()).get("kaufland")!;
    expect(first).toMatchObject({ cut: true, hints: ["townsOnly"] });
    expect(first.markets.map((x) => x.id)).toEqual(["DE9101"]);
    expect(context.cache.store("DE9101")).not.toBeUndefined();
    expect(context.cache.store("DE9102")).toBeUndefined();
    r.calls.length = 0;
    const again = (await new RadiusReader(context).run()).get("kaufland")!;
    expect(again.markets.map((x) => x.id)).toEqual(["DE9101", "DE9102"]);
    expect(r.calls.filter((u) => u.includes("klstorebygeo"))).toEqual([
      "https://filiale.kaufland.de/.klstorebygeo.storeName=DE9102.json",
    ]);
  });
  it("a cut that a cancel caused reports 'cancelled', and no chain after it is read", async () => {
    let stopped = false;
    const { context, r } = ctx({ ticked: ["kaufland", "globus"], stopped: () => stopped });
    const get = context.getFor("kaufland");
    const cancelling: typeof get.get = async (url, o) => {
      if (url.includes("klstorebygeo")) {
        stopped = true;
        throw new FetchFailure("cancelled", "cancelled");
      }
      return get.get(url, o);
    };
    const reads = await new RadiusReader({
      ...context,
      getFor: (id) => (id === "kaufland" ? { ...get, get: cancelling } : context.getFor(id)),
    }).run();
    expect([...reads].map(([id, read]) => [id, read.error])).toEqual([["kaufland", "cancelled"]]);
    expect(r.calls.filter((u) => u.includes("globus.de"))).toEqual([]);
  });
  it("asks exactly the servers that the notice before the first search names (searchHosts), for each chain alone", async () => {
    for (const c of CHAINS) {
      const { context, r } = ctx({ ticked: [c.id] });
      await new RadiusReader(context).run();
      const asked = [...new Set(r.calls.map((u) => new URL(u).host))].sort();
      const named = searchHosts([c.id])
        .flatMap((h) => h.hosts)
        .sort();
      expect(asked, c.id).toEqual(named);
    }
  });
});
