// Rows without coordinates that the radius search places through the chain's own source (#625); self-written data, invented ids.
import { describe, expect, it } from "vitest";
import { buildOutcome } from "../src/radiusSearch";
import { lidlTownSlugs, MAX_KAUFLAND_FILES } from "../src/radiusTowns";
import { kauflandFiles, MAX_OWN_KAUFLAND, ownTowns, searchFill, unplacedRows } from "../src/radiusOwn";
import { RadiusCache } from "../src/radiusCache";
import { RadiusReader, type ReadContext } from "../src/radiusRead";
import { mergeStops } from "../src/stopsMerge";
import { chainIdOf, type Stop } from "../src/stops";
import { CHAINS } from "../src/chains";
import type { ChainId, Market } from "../src/chains/types";
import { chainGet } from "../src/fetchChainRun";
import { createGeoGet } from "../src/geoGet";
import { HOME, instantClock, KAUFLAND_SLUGS, lidlSitemap, pages, recorder } from "./radiusFixtures";
import { sitemap, storeJson } from "./chains/kauflandFixtures";
import { townPage, townPayload } from "./chains/lidlPayloadFixtures";

const row = (chain: string, id: string | undefined, over: Partial<Stop> = {}): Stop => ({
  chain,
  chainId: chainIdOf(chain),
  name: `${chain} Entenhausen`,
  address: "Dorfstraße 1, 50999 Entenhausen",
  ...(id ? { id } : {}),
  use: "yes",
  ...over,
});

describe("unplacedRows", () => {
  it("takes rows of the chain with an own id and no coordinates, once per id, and not 'no', placed or foreign-id rows", () => {
    const rows = [
      row("Kaufland", "DE8801"),
      row("Kaufland", "DE8801"),
      row("Kaufland", "DE8802", { use: "no" }),
      row("Kaufland", "DE8803", { lat: 50.9, lng: 6.9 }),
      row("Kaufland", "osm:node/55"),
      row("Kaufland", undefined),
      row("Kaufland", "DE8804", { use: "auto" }),
      row("Lidl", "DE90077"),
    ];
    expect(unplacedRows(rows, "kaufland").map((r) => r.id)).toEqual(["DE8801", "DE8804"]);
    expect(unplacedRows(rows, "lidl").map((r) => r.id)).toEqual(["DE90077"]);
  });
});

describe("kauflandFiles", () => {
  const slugs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `DE${1000 + i}`, slug: `x-${1000 + i}` }));
  const inMap = (ids: string[]) => new Set(ids);
  it("puts the own ids first, at most MAX_OWN_KAUFLAND, reads each file once and keeps the cap of 40", () => {
    const own = Array.from({ length: 15 }, (_, i) => `DE${8800 + i}`);
    const { ids, capped } = kauflandFiles(own, slugs(100), MAX_KAUFLAND_FILES, inMap([...own, "DE1002"]));
    expect(ids).toHaveLength(MAX_KAUFLAND_FILES);
    expect(ids.slice(0, MAX_OWN_KAUFLAND)).toEqual(own.slice(0, MAX_OWN_KAUFLAND));
    expect(ids[MAX_OWN_KAUFLAND]).toBe("DE1000");
    expect(new Set(ids).size).toBe(ids.length);
    // Only candidates left out by the cap count as capped, not own ids left out by theirs.
    expect(capped).toBe(true);
    expect(kauflandFiles(own, slugs(5), MAX_KAUFLAND_FILES, inMap(own)).capped).toBe(false);
  });
  it("a candidate that is also an own id is read once", () => {
    const r = kauflandFiles(["DE1001"], slugs(3), 40, inMap(["DE1001"]));
    expect(r).toEqual({ ids: ["DE1001", "DE1000", "DE1002"], capped: false });
  });
  it("skips an id that is not in the sitemap (a closed store) and one that does not fit the store pattern", () => {
    const r = kauflandFiles(
      ["DE8801", "DE8802", "DE88/../x", "de8803"],
      slugs(1),
      40,
      inMap(["DE8802", "DE88/../x", "de8803"]),
    );
    expect(r).toEqual({ ids: ["DE8802", "DE1000"], capped: false });
  });
});

describe("lidlTownSlugs with towns already taken", () => {
  it("skips them at no cost to the budget", () => {
    const towns = [
      { town: "Köln", km: 1 },
      { town: "Bergisch Gladbach", km: 5 },
    ];
    const r = lidlTownSlugs(["koeln", "bergisch-gladbach"], towns, 1, () => 1, ["koeln"]);
    expect(r.picked).toEqual([{ slug: "bergisch-gladbach", pages: 1 }]);
    expect(r.more).toBe(false);
  });
});

describe("ownTowns", () => {
  it("reads the town after the postcode of the last address part, nothing from an address without one", () => {
    expect(ownTowns([row("Lidl", "DE90077"), row("Lidl", "DE90078", { address: "Dorfweg" })])).toEqual([
      { town: "Entenhausen", km: 0 },
    ]);
  });
});

function setup(known: Stop[], ticked: ReadContext["ticked"]) {
  const r = recorder(pages());
  const clock = instantClock();
  const gets = new Map<string, ReturnType<typeof chainGet>>();
  const context: ReadContext = {
    home: HOME,
    radius: 15,
    ticked,
    known,
    rows: known,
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
    photon: createGeoGet(r.transport, undefined, clock),
    overpass: createGeoGet(r.transport, undefined, clock),
    cache: new RadiusCache(),
    bytes: () => 0,
    step: () => undefined,
    stopped: () => false,
  };
  return { context, r };
}

const FILE = "https://filiale.kaufland.de/.klstorebygeo.storeName=";
const entenhausen = { lat: "50.9700000", lng: "6.9000000", pc: "50999", t: "Entenhausen", cn: "Kaufland Entenhausen" };
const withSitemap = (extra: string[]) => sitemap([...KAUFLAND_SLUGS, ...extra]);
const asRow = (stop: Stop, index = 1) => ({ stop, raw: "", nth: 0, index });
const lidlOf = (id: string, zip: string, city: string, lat: number, lon: number) => ({
  id,
  zip,
  city,
  street: "Dorfstr. 1",
  lat,
  lon,
});

describe("the radius search places a stored row through the chain's own source (#625)", () => {
  it("Kaufland: a row with an id and no coordinates in a town outside the index gets its file read and its coordinates", async () => {
    const known = [row("Kaufland", "DE8801")];
    const { context, r } = setup(known, ["kaufland"]);
    r.set("https://filiale.kaufland.de/.sitemap.xml", withSitemap(["entenhausen-8801"]));
    r.set(`${FILE}DE8801.json`, storeJson("DE8801", entenhausen));
    const reads = await new RadiusReader(context).run();
    // Its file comes first, before the files of the index towns.
    expect(r.calls.filter((u) => u.includes("klstorebygeo"))[0]).toBe(`${FILE}DE8801.json`);
    const outcome = buildOutcome(HOME, 15, ["kaufland"], reads, known);
    const merged = mergeStops([asRow(known[0])], {
      found: outcome.found,
      fill: outcome.fill,
      home: HOME,
      radius: 15,
      searched: [],
      written: [],
    });
    expect(merged.rows[0].changed).toBe(true);
    expect(merged.rows[0].stop).toMatchObject({ id: "DE8801", use: "yes", lat: 50.97, lng: 6.9 });
  });
  it("Kaufland: own ids take at most 10 of the 40 files and the places near the user are still read", async () => {
    const ids = Array.from({ length: 45 }, (_, i) => `DE${8800 + i}`);
    const own = ids.map((id) => row("Kaufland", id));
    const { context, r } = setup(own, ["kaufland"]);
    r.set("https://filiale.kaufland.de/.sitemap.xml", withSitemap(ids.map((id) => `entenhausen-${id.slice(2)}`)));
    const read = (await new RadiusReader(context).run()).get("kaufland")!;
    const files = r.calls.filter((u) => u.includes("klstorebygeo"));
    expect(files.length).toBeLessThanOrEqual(MAX_KAUFLAND_FILES);
    expect(files.filter((u) => /DE88\d\d\.json/.test(u))).toHaveLength(MAX_OWN_KAUFLAND);
    expect(files.some((u) => u.endsWith("DE9101.json"))).toBe(true);
    // Own ids left out by their cap of 10 do not make the search incomplete.
    expect(read.hints).not.toContain("capped");
  });
  it("Kaufland: an id that is not in the sitemap (a closed store) costs no request, and a missing file leaves the row as it is", async () => {
    const { context, r } = setup([row("Kaufland", "DE8801"), row("Kaufland", "DE8802")], ["kaufland"]);
    r.set("https://filiale.kaufland.de/.sitemap.xml", withSitemap(["entenhausen-8802"]));
    const read = (await new RadiusReader(context).run()).get("kaufland")!;
    expect(r.calls.some((u) => u.includes("DE8801"))).toBe(false);
    expect(r.calls.some((u) => u.includes("DE8802"))).toBe(true);
    expect(read.error).toBeUndefined();
    expect(read.markets.map((m) => m.id)).not.toContain("DE8802");
    // An id that the sitemap does not list is a store that is gone, and so is one whose file is missing (#633).
    expect(read.absent).toEqual(["DE8801", "DE8802"]);
  });
  it("buildOutcome hands on the absent ids of a chain read without error, none after a cut or an error (#633)", () => {
    const reads = new Map<string, import("../src/radiusSearch").ChainRead>([
      ["kaufland", { markets: [], absent: ["DE8801"] }],
      ["lidl", { markets: [], absent: ["DE90077"], cut: true }],
      ["penny", { markets: [], absent: ["1"], error: "changed" }],
    ]);
    const o = buildOutcome(HOME, 15, ["kaufland", "lidl", "penny"], reads, []);
    expect(o.absent).toEqual({ kaufland: ["DE8801"], lidl: [] });
  });
  it("Kaufland: only a file the site says is gone (404) counts as absent, an unreadable one (a page without a store) does not (#633)", async () => {
    const rows = [row("Kaufland", "DE8801"), row("Kaufland", "DE8802"), row("Kaufland", "DE8803")];
    const { context, r } = setup(rows, ["kaufland"]);
    r.set(
      "https://filiale.kaufland.de/.sitemap.xml",
      withSitemap(["entenhausen-8801", "entenhausen-8802", "entenhausen-8803"]),
    );
    r.set(`${FILE}DE8802.json`, { status: 200, text: "<html>no store</html>", headers: {}, bytes: 21 });
    r.set(`${FILE}DE8803.json`, "{}");
    const read = (await new RadiusReader(context).run()).get("kaufland")!;
    expect(read.error).toBeUndefined();
    expect(read.absent).toEqual(["DE8801"]);
    // The unreadable files are not remembered as missing: the next search asks again.
    expect(context.cache.store("DE8801")).toBeNull();
    expect(context.cache.store("DE8802")).toBeUndefined();
    expect(context.cache.store("DE8803")).toBeUndefined();
  });
  it("Kaufland: when almost all files asked for are unreadable the reading is 'changed', not a list of closed stores (#633)", async () => {
    const ids = ["DE8801", "DE8802", "DE8803", "DE8804"];
    const { context, r } = setup(
      ids.map((id) => row("Kaufland", id)),
      ["kaufland"],
    );
    r.set("https://filiale.kaufland.de/.sitemap.xml", withSitemap(ids.map((id) => `entenhausen-${id.slice(2)}`)));
    for (const id of [...ids, ...KAUFLAND_SLUGS.map((x) => `DE${x.slice(-4)}`)])
      r.set(`${FILE}${id}.json`, { status: 200, text: "<html></html>", headers: {}, bytes: 13 });
    const read = (await new RadiusReader(context).run()).get("kaufland")!;
    expect(read.error).toBe("changed");
  });
  it("Kaufland: a row set to 'no' causes no request", async () => {
    const { context, r } = setup([row("Kaufland", "DE8801", { use: "no" })], ["kaufland"]);
    r.set("https://filiale.kaufland.de/.sitemap.xml", withSitemap(["entenhausen-8801"]));
    await new RadiusReader(context).run();
    expect(r.calls.some((u) => u.includes("DE8801"))).toBe(false);
  });
  function lidlSetup(known: Stop[], ticked: ChainId[], towns = ["koeln", "bergisch-gladbach", "entenhausen"]) {
    const s = setup(known, ticked);
    s.r.set("https://www.lidl.de/s/de-DE/filialen/sitemap.xml", lidlSitemap(towns));
    s.r.set("https://www.lidl.de/s/de-DE/filialen/entenhausen/", townPage("b9"));
    s.r.set(
      "https://www.lidl.de/s/de-DE/filialen/entenhausen/_payload.json?_b=b9",
      townPayload([lidlOf("DE90077", "50999", "Entenhausen", 50.97, 6.9)], []),
    );
    return s;
  }
  it("Lidl: the town of the row's address is read, the near towns keep their pages, and the row gets its coordinates through the merge", async () => {
    const known = [row("Lidl", "DE90077")];
    const { context, r } = lidlSetup(known, ["lidl"]);
    const reads = await new RadiusReader(context).run();
    const pagesRead = r.calls.filter(
      (u) => u.includes("/filialen/") && !u.includes("sitemap") && !u.includes("_payload"),
    );
    expect(pagesRead[0]).toContain("entenhausen");
    expect(pagesRead.some((u) => u.includes("/koeln/"))).toBe(true);
    expect(pagesRead.some((u) => u.includes("/bergisch-gladbach/"))).toBe(true);
    const outcome = buildOutcome(HOME, 15, ["lidl"], reads, known);
    const merged = mergeStops([asRow(known[0])], {
      found: outcome.found,
      fill: outcome.fill,
      home: HOME,
      radius: 15,
      searched: [],
      written: [],
    });
    expect(merged.rows[0].stop).toMatchObject({ id: "DE90077", lat: 50.97, lng: 6.9 });
  });
  it("Lidl: a row whose address names no postcode and town is not placed through its own town, as searchFill says (#633)", async () => {
    const withTown = [row("Lidl", "DE90077")];
    const noTown = [row("Lidl", "DE90077", { address: "Dorfstraße" })];
    expect(searchFill(withTown[0])).toBe("always");
    expect(searchFill(noTown[0])).toBe("inside");
    for (const [known, placed] of [
      [withTown, true],
      [noTown, false],
    ] as const) {
      const { context } = lidlSetup([...known], ["lidl"]);
      const reads = await new RadiusReader(context).run();
      const o = buildOutcome(HOME, 15, ["lidl"], reads, [...known]);
      const m = mergeStops([asRow(known[0])], {
        found: o.found,
        fill: o.fill,
        home: HOME,
        radius: 15,
        searched: [],
        written: [],
      });
      expect(m.rows[0].stop.lat !== undefined).toBe(placed);
    }
  });
  it("Lidl: the towns of rows take one page in all, the others are not read before the near towns", async () => {
    const known = [row("Lidl", "DE90077"), row("Lidl", "DE90078", { address: "Weg 2, 50998 Gansdorf" })];
    const { context, r } = lidlSetup(known, ["lidl"], ["koeln", "bergisch-gladbach", "entenhausen", "gansdorf"]);
    r.set("https://www.lidl.de/s/de-DE/filialen/gansdorf/", townPage("b8"));
    await new RadiusReader(context).run();
    expect(r.calls.some((u) => u.includes("/gansdorf/"))).toBe(false);
    expect(r.calls.some((u) => u.includes("/koeln/"))).toBe(true);
  });
  it("Lidl: a town of a row that is also a town near the user does not shrink the budget of the near towns", async () => {
    const known = [row("Lidl", "DE90001", { address: "Beispielstr. 20, 50667 Köln" })];
    const { context, r } = lidlSetup(known, ["lidl"]);
    const read = (await new RadiusReader(context).run()).get("lidl")!;
    const pagesRead = r.calls.filter(
      (u) => u.includes("/filialen/") && !u.includes("sitemap") && !u.includes("_payload"),
    );
    expect(pagesRead.filter((u) => u.includes("/koeln/"))).toHaveLength(1);
    expect(pagesRead.some((u) => u.includes("/bergisch-gladbach/"))).toBe(true);
    expect(read.hints).not.toContain("capped");
  });
  it("Lidl: the own town taking its page does not make the search incomplete", async () => {
    const known = [row("Lidl", "DE90077"), row("Lidl", "DE90078", { address: "Weg 2, 50998 Gansdorf" })];
    const { context } = lidlSetup(known, ["lidl"], ["koeln", "bergisch-gladbach", "entenhausen", "gansdorf"]);
    const read = (await new RadiusReader(context).run()).get("lidl")!;
    expect(read.hints).not.toContain("capped");
  });
  it("Lidl: a row of a chain that is not ticked causes no request to it", async () => {
    const { context, r } = lidlSetup([row("Lidl", "DE90077")], ["penny"]);
    await new RadiusReader(context).run();
    expect(r.calls.some((u) => u.includes("lidl.de"))).toBe(false);
  });
});

describe("a store read for a row without coordinates only fills that row (#625)", () => {
  const market = (id: string, lat: number, lon: number): Market => ({
    chain: "kaufland",
    id,
    label: id,
    zip: "50999",
    town: "Entenhausen",
    lat,
    lon,
  });
  const reads = (markets: Market[]) => new Map([["kaufland", { markets }]]);
  const merge = (known: Stop[], markets: Market[]) => {
    const o = buildOutcome(HOME, 15, ["kaufland"], reads(markets), known);
    return mergeStops(
      known.map((k, i) => asRow(k, i + 1)),
      { found: o.found, fill: o.fill, home: HOME, radius: 15, searched: [], written: [] },
    );
  };
  it("a row set to yes that lies outside the radius gets its coordinates and is marked outside", () => {
    const known = [row("Kaufland", "DE8801")];
    const m = merge(known, [market("DE8801", 51.2, 7.3)]);
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0].stop).toMatchObject({ lat: 51.2, lng: 7.3 });
    expect(m.rows[0].outside).toBe(true);
  });
  it("a row inside the radius but not among the ten nearest gets its coordinates", () => {
    const near = Array.from({ length: 12 }, (_, i) => market(`DE${7000 + i}`, 50.94 + i * 0.001, 6.96));
    const far = market("DE8801", 50.99, 6.96);
    const known = [row("Kaufland", "DE8801")];
    const o = buildOutcome(HOME, 15, ["kaufland"], reads([...near, far]), known);
    expect(o.found.some((f) => f.id === "DE8801")).toBe(false);
    const m = merge(known, [...near, far]);
    expect(m.rows[0].stop).toMatchObject({ id: "DE8801", lat: 50.99 });
  });
  it("such a store never adds a row: without a row of that id nothing is added for it", () => {
    const m = merge([row("Kaufland", "DE8801")], [market("DE8802", 51.2, 7.3)]);
    expect(m.rows.map((r) => r.stop.id)).toEqual(["DE8801"]);
    const none = merge([], [market("DE8801", 51.2, 7.3)]);
    expect(none.rows).toEqual([]);
    const direct = mergeStops([], {
      fill: [{ chain: "Kaufland", name: "Kaufland", lat: 50.95, lng: 6.96, id: "DE8803" }],
      home: HOME,
      radius: 15,
      searched: [],
      written: [],
      found: [],
    });
    expect(direct.rows).toEqual([]);
  });
  it("a row with auto inside the radius but not among the ten nearest is filled too", () => {
    const near = Array.from({ length: 12 }, (_, i) => market(`DE${7000 + i}`, 50.94 + i * 0.001, 6.96));
    const far = market("DE8801", 50.99, 6.96);
    const m = merge([row("Kaufland", "DE8801", { use: "auto" })], [...near, far]);
    expect(m.rows[0].stop).toMatchObject({ id: "DE8801", lat: 50.99 });
    expect(m.rows[0].stop.use).toBe("auto");
  });
  it("a row the search wrote itself (in `written`) keeps the old rule: an auto row outside the top ten is not filled by a fill hit", () => {
    const known = [row("Kaufland", "DE8801", { use: "auto" })];
    const o = buildOutcome(HOME, 15, ["kaufland"], reads([market("DE8801", 50.99, 6.96)]), known);
    const m = mergeStops([asRow(known[0])], {
      found: [],
      fill: o.fill,
      home: HOME,
      radius: 15,
      searched: [],
      written: ["kaufland|DE8801"],
    });
    expect(m.rows[0].stop.lat).toBeUndefined();
  });
  it("a row with auto outside the radius is not filled (the rule of the merge stays)", () => {
    const m = merge([row("Kaufland", "DE8801", { use: "auto" })], [market("DE8801", 51.2, 7.3)]);
    expect(m.rows[0].stop.lat).toBeUndefined();
  });
});
