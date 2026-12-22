import { describe, expect, it } from "vitest";
import {
  candidatesFor,
  findKauflandMarkets,
  listKauflandStores,
  readKauflandStores,
  MAX_CANDIDATES,
  NeedsTown,
  parseSitemap,
  parseStore,
  SITEMAP_PATH,
  storePath,
} from "../../src/chains/kauflandMarkets";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { sitemap, storeJson } from "./kauflandFixtures";

const ORIGIN = "https://filiale.kaufland.de";

describe("parseSitemap", () => {
  it("reads the store pages with their ids and ignores everything else", () => {
    const xml = sitemap(
      ["hamm-mitte-1430", "ingolstadt-muenchener-str--1323", "hamm-mitte-1430"],
      [
        "<url><loc>https://filiale.kaufland.de/angebote.html</loc></url>",
        "<url><loc>https://evil.example/service/filiale/boese-1111.html</loc></url>",
        "<url><loc>https://www.kaufland.de/service/filiale/boese-2222.html</loc></url>",
        "<url><loc>https://filiale.kaufland.de/service/filiale/../x-3333.html</loc></url>",
        "<url><loc>https://filiale.kaufland.de/service/filiale/ohne-nummer.html</loc></url>",
      ].join(""),
    );
    expect(parseSitemap(xml)).toEqual([
      { id: "DE1430", slug: "hamm-mitte" },
      { id: "DE1323", slug: "ingolstadt-muenchener-str-" },
    ]);
  });

  it("reads nothing from garbage and caps the number of stores", () => {
    expect(parseSitemap("<html>")).toEqual([]);
    const many = sitemap(Array.from({ length: 4000 }, (_, i) => `ort-${1000 + i}`));
    expect(parseSitemap(many).length).toBeLessThanOrEqual(3000);
  });
});

describe("candidatesFor", () => {
  // Slug shapes of the real sitemap: shortened names, dropped parts, abbreviations, a double dash.
  const stores = parseSitemap(
    sitemap([
      "hamm-mitte-1430",
      "hamm-heessen-1440",
      "hammelburg-1500",
      "duesseldorf-nord-1600",
      "frankfurt-main-griesheim-1483",
      "frankfurt-am-main-2553",
      "ludwigshafen-5453",
      "brandenburg-3270",
      "landsberg-am-penz-feld-6450",
      "bad-neustadt-a-d-saale-1713",
      "neustadt-a-d-donau-3690",
      "neumarkt-i-d-opf--2420",
    ]),
  );
  const ids = (town: string) => candidatesFor(stores, town).map((s) => s.id);

  it("matches the first word of the town, not a longer word", () => {
    expect(ids("Hamm")).toEqual(["DE1430", "DE1440"]);
    expect(ids("Düsseldorf")).toEqual(["DE1600"]);
    expect(ids("")).toEqual([]);
    expect(ids("am")).toEqual([]);
    expect(ids("Nirgendwo")).toEqual([]);
  });

  it("finds the stores for the official name when the slug shortens or drops parts", () => {
    expect(ids("Ludwigshafen am Rhein")).toEqual(["DE5453"]);
    expect(ids("Brandenburg an der Havel")).toEqual(["DE3270"]);
    expect(ids("Landsberg am Lech")).toEqual(["DE6450"]);
    expect(ids("Neustadt an der Donau")).toEqual(["DE3690"]);
    expect(ids("Neumarkt in der Oberpfalz")).toEqual(["DE2420"]);
  });

  it("puts the slug that starts with the whole name first, then the one with most words in common", () => {
    expect(ids("Frankfurt am Main")).toEqual(["DE2553", "DE1483"]);
    expect(ids("Frankfurt Main")).toEqual(["DE1483", "DE2553"]);
  });

  it("reads at most 40 stores", () => {
    const berlin = parseSitemap(sitemap(Array.from({ length: 60 }, (_, i) => `berlin-b${i}-${2000 + i}`)));
    expect(candidatesFor(berlin, "Berlin")).toHaveLength(MAX_CANDIDATES);
  });
});

describe("parseStore", () => {
  it("makes a market with name, street and town", () => {
    expect(
      parseStore(
        storeJson("DE1430", { cn: "Kaufland Hamm-Mitte", sn: "Beispielplatz 2-4", pc: "59063", t: "Hamm" }),
        "DE1430",
      ),
    ).toEqual({
      chain: "kaufland",
      id: "DE1430",
      label: "Kaufland Hamm-Mitte, Beispielplatz 2-4, 59063 Hamm",
      name: "Kaufland Hamm-Mitte",
      street: "Beispielplatz 2-4",
      zip: "59063",
      town: "Hamm",
      lat: 51,
      lon: 7,
    });
  });

  it("keeps the coordinates of the store file (strings of 7 decimals, 5 kept) and none for a hostile or foreign pair", () => {
    const at = (over: Record<string, unknown>) => parseStore(storeJson("DE1430", over), "DE1430")!;
    expect(at({ lat: "51.6657473", lng: "7.8286128" })).toMatchObject({ lat: 51.66575, lon: 7.82861 });
    for (const over of [
      { lat: "0", lng: "0" },
      { lat: "1e308", lng: "1e308" },
      { lat: "NaN", lng: "NaN" },
      { lat: "", lng: "" },
      { lat: 51, lng: null },
      { lat: "48.85", lng: "2.35" },
    ]) {
      expect(at(over).lat).toBeUndefined();
      expect(at(over).lon).toBeUndefined();
    }
  });

  it("rejects another store's file, a bad postcode, a missing town and garbage", () => {
    expect(parseStore(storeJson("DE9999"), "DE1430")).toBeNull();
    expect(parseStore(storeJson("DE1430", { pc: "123" }), "DE1430")).toBeNull();
    expect(parseStore(storeJson("DE1430", { t: "" }), "DE1430")).toBeNull();
    expect(parseStore("nope", "DE1430")).toBeNull();
    expect(parseStore(storeJson("../x"), "../x")).toBeNull();
  });

  it("makes plain text of hostile names", () => {
    const m = parseStore(storeJson("DE1430", { cn: "<b>Kauf</b>land\n# X [[y]]", sn: "A|B" }), "DE1430")!;
    expect(m.label).not.toMatch(/[<>\n]/);
    expect(m.label).toContain("[[y]]");
  });
});

describe("findKauflandMarkets", () => {
  const slugs = ["beispielstadt-nord-1001", "beispielstadt-sued-1002", "beispielstadt-ost-1003", "anderswo-1004"];
  const table = (over: Record<string, string | FetchFailure> = {}) => ({
    [SITEMAP_PATH]: sitemap(slugs),
    [storePath("DE1001")]: storeJson("DE1001", { pc: "12345" }),
    [storePath("DE1002")]: storeJson("DE1002", { pc: "12347" }),
    [storePath("DE1003")]: storeJson("DE1003", { pc: "12345" }),
    ...over,
  });

  it("reads the sitemap and the store files of the town's candidates, and puts the postcode first", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    const found = (await findKauflandMarkets({ zip: "12347", town: "Beispielstadt" }, get)).markets;
    expect(found.map((m) => m.id)).toEqual(["DE1002", "DE1001", "DE1003"]);
    expect(calls.map((c) => c.url.replace(ORIGIN, ""))).toEqual([
      SITEMAP_PATH,
      storePath("DE1001"),
      storePath("DE1002"),
      storePath("DE1003"),
    ]);
  });

  it("never reads the disallowed store finder or another host", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    await findKauflandMarkets({ town: "Beispielstadt" }, get);
    for (const c of calls) {
      expect(c.url).toMatch(/^https:\/\/filiale\.kaufland\.de\//);
      expect(c.url).not.toMatch(/klstorefinder|storefinder_/);
    }
  });

  it("says that the town is needed for a postcode alone, and sends nothing", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    await expect(findKauflandMarkets({ zip: "12345" }, get)).rejects.toBeInstanceOf(NeedsTown);
    // The same reading of the digits as the shared search: spaces and a postcode typed in part are still a postcode, never "no store".
    for (const zip of ["59 063", "590", "12", "1"]) {
      await expect(findKauflandMarkets({ zip }, get)).rejects.toBeInstanceOf(NeedsTown);
      await expect(findKauflandMarkets({ zip, town: "am" }, get)).rejects.toBeInstanceOf(NeedsTown);
    }
    expect(await findKauflandMarkets({}, get)).toEqual({ markets: [] });
    expect(await findKauflandMarkets({ zip: "abc" }, get)).toEqual({ markets: [] });
    expect(calls).toEqual([]);
  });

  it("finds the store of an official town name whose store file says the short name", async () => {
    const { get } = fakeGet(
      {
        [SITEMAP_PATH]: sitemap(["ludwigshafen-5453", "anderswo-1004"]),
        [storePath("DE5453")]: storeJson("DE5453", { pc: "67059", t: "Ludwigshafen" }),
      },
      ORIGIN,
    );
    const found = (await findKauflandMarkets({ town: "Ludwigshafen am Rhein" }, get)).markets;
    expect(found.map((m) => m.id)).toEqual(["DE5453"]);
  });

  it("skips a store file that is missing or broken", async () => {
    const { get } = fakeGet(table({ [storePath("DE1001")]: "garbage" }), ORIGIN);
    const found = (await findKauflandMarkets({ town: "Beispielstadt" }, get)).markets;
    expect(found.map((m) => m.id)).toEqual(["DE1002", "DE1003"]);
    const noFile = table();
    delete (noFile as Record<string, unknown>)[storePath("DE1002")];
    expect(
      (await findKauflandMarkets({ town: "Beispielstadt" }, fakeGet(noFile, ORIGIN).get)).markets.map((m) => m.id),
    ).toEqual(["DE1001", "DE1003"]);
  });

  it("lets a refusal end the search, but returns what it has after a limit", async () => {
    const blocked = fakeGet(table({ [SITEMAP_PATH]: new FetchFailure("blocked", "no") }), ORIGIN);
    await expect(findKauflandMarkets({ town: "Beispielstadt" }, blocked.get)).rejects.toMatchObject({
      kind: "blocked",
    });
    const limit = fakeGet(table({ [storePath("DE1002")]: new FetchFailure("limit", "spent") }), ORIGIN);
    const found = (await findKauflandMarkets({ town: "Beispielstadt" }, limit.get)).markets;
    expect(found.map((m) => m.id)).toEqual(["DE1001"]);
    expect(limit.calls).toHaveLength(3);
  });

  it("fails visibly when the sitemap is not there, empty or of another shape (never an empty result)", async () => {
    const q = { town: "Beispielstadt" };
    await expect(findKauflandMarkets(q, fakeGet({}, ORIGIN).get)).rejects.toMatchObject({ kind: "unexpected" });
    await expect(findKauflandMarkets(q, fakeGet({ [SITEMAP_PATH]: sitemap([]) }, ORIGIN).get)).rejects.toMatchObject({
      kind: "unexpected",
    });
    await expect(
      findKauflandMarkets(q, fakeGet({ [SITEMAP_PATH]: "<html>new</html>" }, ORIGIN).get),
    ).rejects.toBeInstanceOf(FetchFailure);
  });

  it("finds nothing, without an error, for a town without a Kaufland", async () => {
    const { get } = fakeGet(table(), ORIGIN);
    expect(await findKauflandMarkets({ town: "Nirgendwo" }, get)).toEqual({ markets: [] });
  });
});

describe("findKauflandMarkets with slugs of the real sitemap", () => {
  // Slugs as the real store list writes them; the store files give the official town and postcode (written here by hand).
  const real: [string, string, string][] = [
    ["halle-saale--1393", "06108", "Halle (Saale)"],
    ["halle-saale--sued-neust--3310", "06124", "Halle (Saale)"],
    ["frankfurt-main-griesheim-1483", "65933", "Frankfurt am Main"],
    ["bad-salzungen-1573", "36433", "Bad Salzungen"],
    ["bad-neustadt-a-d-saale-1713", "97616", "Bad Neustadt a.d. Saale"],
    ["bad-oldesloe-1853", "23843", "Bad Oldesloe"],
    ["frankfurt-am-main-2553", "60314", "Frankfurt am Main"],
    ["frankfurt-oder-josef-ge-3440", "15234", "Frankfurt (Oder)"],
    ["neustadt-a-d-donau-3690", "93333", "Neustadt a.d. Donau"],
    ["frankfurt-oder--4660", "15230", "Frankfurt (Oder)"],
    ["bad-aibling-4900", "83043", "Bad Aibling"],
    ["neustadt-an-der-aisch-5420", "91413", "Neustadt a.d. Aisch"],
    ["bad-windsheim-5440", "91438", "Bad Windsheim"],
    ["neustadt-in-sachsen-5680", "01844", "Neustadt in Sachsen"],
    ["bad-segeberg-6550", "23795", "Bad Segeberg"],
    ["frankfurt-oder-heilbron-7600", "15232", "Frankfurt (Oder)"],
    ["berlin-spandau-1643", "13581", "Berlin"],
    ["berlin-mitte-1770", "10115", "Berlin"],
    ["hamm-mitte-1780", "59065", "Hamm"],
    ["hamm-heessen-1790", "59073", "Hamm"],
  ];
  const run = async (query: { zip?: string; town?: string }) => {
    const files: Record<string, string> = { [SITEMAP_PATH]: sitemap(real.map(([slug]) => slug)) };
    for (const [slug, pc, t] of real) {
      const id = `DE${slug.match(/(\d+)$/)![1]}`;
      files[storePath(id)] = storeJson(id, { pc, t });
    }
    const { get, calls } = fakeGet(files, ORIGIN);
    const res = await findKauflandMarkets(query, get);
    return { ids: res.markets.map((m) => m.id), ambiguous: res.ambiguous === true, reads: calls.length - 1 };
  };

  it('finds only "Bad Windsheim" for that town and reads only its store file, not every "bad-*" store', async () => {
    expect(await run({ town: "Bad Windsheim" })).toEqual({ ids: ["DE5440"], ambiguous: false, reads: 1 });
  });

  it("keeps Frankfurt (Oder) apart from Frankfurt am Main, with and without a postcode", async () => {
    const noZip = await run({ town: "Frankfurt (Oder)" });
    expect(noZip.ids).toHaveLength(3);
    expect(noZip.ids).not.toContain("DE2553");
    expect(noZip.ids).not.toContain("DE1483");
    expect(noZip.ambiguous).toBe(false);
    const main = await run({ zip: "60311", town: "Frankfurt am Main" });
    expect(main.ids).toEqual(["DE2553"]); // Griesheim (65933) is another postcode region
    expect(main.ids).not.toContain("DE4660");
  });

  it("finds the real Griesheim, Halle and Spandau stores by town and district without a postcode", async () => {
    const griesheim = await run({ town: "Frankfurt Griesheim" });
    expect(griesheim.ids).toContain("DE1483");
    expect(griesheim.ids).not.toContain("DE4660");
    const halle = await run({ town: "Halle Neustadt" });
    expect(halle.ids.sort()).toEqual(["DE1393", "DE3310"]);
    const spandau = await run({ town: "Berlin Spandau" });
    expect(spandau.ids).toEqual(["DE1643"]);
    const mitte = await run({ town: "Hamm Mitte" });
    expect(mitte.ids).toEqual(["DE1780"]);
  });

  it("flags a bare town name that fits several regions, and drops the flag once a postcode narrows it", async () => {
    const frankfurt = await run({ town: "Frankfurt" });
    expect(frankfurt.ambiguous).toBe(true);
    expect(frankfurt.ids).toHaveLength(5);
    const neustadt = await run({ town: "Neustadt" });
    expect(neustadt.ambiguous).toBe(true);
    expect(neustadt.ids.sort()).toEqual(["DE3690", "DE5420", "DE5680"]);
    const narrowed = await run({ zip: "93", town: "Neustadt" });
    expect(narrowed.ambiguous).toBe(false);
    expect(narrowed.ids).toEqual(["DE3690"]);
  });

  it("finds Halle (Saale) by the short name", async () => {
    expect(await run({ town: "Halle" })).toEqual({ ids: ["DE1393", "DE3310"], ambiguous: false, reads: 2 });
  });

  it("does not match another Bad town by the first word alone", async () => {
    const res = await run({ town: "Bad Segeberg" });
    expect(res.ids).toEqual(["DE6550"]);
    expect(res.reads).toBe(1);
  });

  it('finds a district store by a postcode or by the spelling with a hyphen or bracket (store file: town "Berlin")', async () => {
    expect((await run({ zip: "13581", town: "Berlin Spandau" })).ids).toEqual(["DE1643"]);
    expect((await run({ town: "Berlin-Spandau" })).ids).toEqual(["DE1643"]);
    expect((await run({ town: "Berlin (Spandau)" })).ids).toEqual(["DE1643"]);
    expect((await run({ zip: "15230", town: "Frankfurt Oder" })).ids).toContain("DE4660");
  });

  it("finds a multi-word town without a postcode (issue #289)", async () => {
    // "Berlin Spandau": the store file says only "Berlin"; the slug picks the candidate, the shared search accepts its town.
    expect(await run({ town: "Berlin Spandau" })).toEqual({ ids: ["DE1643"], ambiguous: false, reads: 1 });
    const oder = await run({ town: "Frankfurt Oder" });
    expect(oder.ids.sort()).toEqual(["DE3440", "DE4660", "DE7600"]);
    expect(oder.ambiguous).toBe(false);
    expect((await run({ town: "Halle Saale" })).ids).toEqual(["DE1393", "DE3310"]);
    const hamm = await run({ town: "Hamm Mitte" });
    expect(hamm.ids).toContain("DE1780");
    expect(hamm.ambiguous).toBe(false);
  });
});

describe("listKauflandStores and readKauflandStores (the radius search)", () => {
  const pages = {
    [SITEMAP_PATH]: sitemap(["koeln-ehrenfeld-9101", "hamburg-altona-9103"]),
    [storePath("DE9101")]: storeJson("DE9101", { lat: "50.951", lng: "6.912", pc: "50823", t: "Köln" }),
  };
  it("lists the store pages with one request and fails when there are none", async () => {
    const { get, calls } = fakeGet(pages, ORIGIN);
    expect((await listKauflandStores(get)).map((s) => s.id)).toEqual(["DE9101", "DE9103"]);
    expect(calls).toHaveLength(1);
    await expect(listKauflandStores(fakeGet({ [SITEMAP_PATH]: sitemap([]) }, ORIGIN).get)).rejects.toMatchObject({
      kind: "unexpected",
    });
  });
  it("reads the given files, skips a missing one and says which were answered", async () => {
    const { get, calls } = fakeGet(pages, ORIGIN);
    const read = await readKauflandStores(["DE9101", "DE9103"], get);
    expect(read.markets.map((m) => [m.id, m.lat, m.lon])).toEqual([["DE9101", 50.951, 6.912]]);
    expect(read.asked).toEqual(["DE9101", "DE9103"]);
    expect(read.cut).toBe(false);
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${storePath("DE9101")}`, `${ORIGIN}${storePath("DE9103")}`]);
  });
  it("tells a missing file (404, 410) from an unreadable one (a page without a store, another status)", async () => {
    const table = {
      ...pages,
      [storePath("DE9102")]: { status: 410, text: "", headers: {}, bytes: 0 },
      [storePath("DE9103")]: "<html>nothing</html>",
      [storePath("DE9104")]: { status: 500, text: "", headers: {}, bytes: 0 },
    };
    const read = await readKauflandStores(
      ["DE9101", "DE9102", "DE9103", "DE9104", "DE9105"],
      fakeGet(table, ORIGIN).get,
    );
    expect(read.markets.map((m) => m.id)).toEqual(["DE9101"]);
    expect(read.missing).toEqual(["DE9102", "DE9105"]);
    expect(read.unreadable).toEqual(["DE9103", "DE9104"]);
    expect(read.asked).toHaveLength(5);
  });
  it("a limit or a cancel ends the reading with what was read, a refusal throws", async () => {
    const limited = async (url: string) => {
      if (url.includes("DE9103")) throw new FetchFailure("limit", "request limit");
      return fakeGet(pages, ORIGIN).get(url);
    };
    const read = await readKauflandStores(["DE9101", "DE9103", "DE9104"], limited);
    expect(read).toMatchObject({ cut: true, asked: ["DE9101"] });
    expect(read.markets).toHaveLength(1);
    const refused = async () => Promise.reject(new FetchFailure("blocked", "no"));
    await expect(readKauflandStores(["DE9101"], refused)).rejects.toMatchObject({ kind: "blocked" });
  });
});
