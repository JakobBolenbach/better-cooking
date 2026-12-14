// Rows without coordinates that the radius search places through the chain's own source (#625); self-written data, invented ids.
import { describe, expect, it } from "vitest";
import { MAX_KAUFLAND_FILES } from "../src/radiusSearch";
import { kauflandFiles, ownTowns, unplacedRows } from "../src/radiusOwn";
import { RadiusReader, type ReadContext } from "../src/radiusRead";
import { buildOutcome } from "../src/radiusSearch";
import { mergeStops } from "../src/stopsMerge";
import { chainIdOf, type Stop } from "../src/stops";
import { CHAINS } from "../src/chains";
import { chainGet } from "../src/fetchChainRun";
import { createGeoGet } from "../src/geoGet";
import { RadiusCache } from "../src/radiusRead";
import { HOME, instantClock, lidlSitemap, pages, recorder } from "./radiusFixtures";
import { storeJson } from "./chains/kauflandFixtures";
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
  it("puts the own ids first, reads each file once and keeps the cap", () => {
    const own = ["DE8801", "DE1002"];
    const { ids, capped } = kauflandFiles(own, slugs(100), MAX_KAUFLAND_FILES);
    expect(ids).toHaveLength(MAX_KAUFLAND_FILES);
    expect(ids.slice(0, 3)).toEqual(["DE8801", "DE1002", "DE1000"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(capped).toBe(true);
  });
  it("is not capped when everything fits, and more own ids than the cap fill it alone", () => {
    expect(kauflandFiles(["DE8801"], slugs(3), 40)).toEqual({
      ids: ["DE8801", "DE1000", "DE1001", "DE1002"],
      capped: false,
    });
    const many = Array.from({ length: 45 }, (_, i) => `DE${8000 + i}`);
    const r = kauflandFiles(many, slugs(3), 40);
    expect(r.ids).toEqual(many.slice(0, 40));
    expect(r.capped).toBe(true);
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

describe("the radius search places a stored row through the chain's own source (#625)", () => {
  it("Kaufland: a row with an id and no coordinates in a town outside the index gets its file read and its coordinates", async () => {
    const known = [row("Kaufland", "DE8801")];
    const { context, r } = setup(known, ["kaufland"]);
    r.set(`${FILE}DE8801.json`, storeJson("DE8801", entenhausen));
    const reads = await new RadiusReader(context).run();
    // Its file comes first, before the files of the index towns.
    expect(r.calls.filter((u) => u.includes("klstorebygeo"))[0]).toBe(`${FILE}DE8801.json`);
    const outcome = buildOutcome(HOME, 15, ["kaufland"], reads);
    const merged = mergeStops([{ stop: known[0], raw: "", nth: 0, index: 1 }], {
      found: outcome.found,
      home: HOME,
      radius: 15,
      searched: [],
      written: [],
    });
    const placed = merged.rows[0];
    expect(placed.changed).toBe(true);
    expect(placed.stop).toMatchObject({ id: "DE8801", use: "yes", lat: 50.97, lng: 6.9 });
  });
  it("Kaufland: the cap of store files still holds with own ids", async () => {
    const own = Array.from({ length: 45 }, (_, i) => row("Kaufland", `DE${8800 + i}`));
    const { context, r } = setup(own, ["kaufland"]);
    const read = (await new RadiusReader(context).run()).get("kaufland")!;
    expect(r.calls.filter((u) => u.includes("klstorebygeo"))).toHaveLength(MAX_KAUFLAND_FILES);
    expect(read.hints).toContain("capped");
  });
  it("Kaufland: a missing file leaves the row as it is and costs no failure", async () => {
    const { context } = setup([row("Kaufland", "DE8801")], ["kaufland"]);
    const read = (await new RadiusReader(context).run()).get("kaufland")!;
    expect(read.error).toBeUndefined();
    expect(read.markets.map((m) => m.id)).not.toContain("DE8801");
  });
  it("Lidl: the town of the row's address is read first, and its store is found by id", async () => {
    const known = [row("Lidl", "DE90077")];
    const { context, r } = setup(known, ["lidl"]);
    r.set(
      "https://www.lidl.de/s/de-DE/filialen/sitemap.xml",
      lidlSitemap(["koeln", "bergisch-gladbach", "entenhausen"]),
    );
    r.set("https://www.lidl.de/s/de-DE/filialen/entenhausen/", townPage("b9"));
    r.set(
      "https://www.lidl.de/s/de-DE/filialen/entenhausen/_payload.json?_b=b9",
      townPayload(
        [{ id: "DE90077", zip: "50999", city: "Entenhausen", street: "Dorfstr. 1", lat: 50.97, lon: 6.9 }],
        [],
      ),
    );
    const read = (await new RadiusReader(context).run()).get("lidl")!;
    expect(r.calls.filter((u) => u.includes("/filialen/") && !u.includes("sitemap"))[0]).toContain("entenhausen");
    expect(read.markets.map((m) => m.id)).toContain("DE90077");
  });
  it("a row of a chain that is not ticked, or switched off, causes no request", async () => {
    const { context, r } = setup([row("Kaufland", "DE8801", { use: "no" })], ["kaufland"]);
    await new RadiusReader(context).run();
    expect(r.calls.some((u) => u.includes("DE8801"))).toBe(false);
  });
});
