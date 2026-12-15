import { describe, expect, it } from "vitest";
import { edeka } from "../../src/chains/edeka";
import { searchPath, searchTerm } from "../../src/chains/edekaData";
import { findEdekaMarkets, parseMarketSearch } from "../../src/chains/edekaMarkets";
import { FetchFailure, PageChanged } from "../../src/chains/types";
import { MARKETS, newShapePage, searchPage } from "./edekaFixtures";
import { fakeGet } from "./fakeGet";

const ORIGIN = "https://www.edeka.de";

describe("EDEKA market search page", () => {
  it("reads the markets that have a page and an offer page, with address and position", () => {
    const { markets } = parseMarketSearch(searchPage())!;
    expect(markets.map((m) => m.id)).toEqual(["700101", "700102"]);
    expect(markets[0]).toEqual({
      chain: "edeka",
      id: "700101",
      label: "EDEKA Beispiel, Musterweg 1, 50667 Beispielstadt",
      name: "EDEKA Beispiel",
      street: "Musterweg 1",
      zip: "50667",
      town: "Beispielstadt",
      lat: 50.94,
      lon: 6.96,
    });
    // The name of the second market has an ampersand, which the page writes as an entity in its tracking attribute.
    expect(markets[1].name).toBe("Probe & Co");
  });
  it("leaves out a market without its own page (no id) and one without an offer page", () => {
    const names = parseMarketSearch(searchPage())!.markets.map((m) => m.name);
    expect(names).not.toContain("Ohne Seite");
    expect(names).not.toContain("Ohne Angebote");
  });
  it('counts the markets it leaves out, so the user can tell "not found" from "found, but not usable"', () => {
    expect(parseMarketSearch(searchPage())!.skipped).toBe(2);
    expect(parseMarketSearch(searchPage([MARKETS[0], MARKETS[0]]))!.skipped).toBe(0);
    expect(parseMarketSearch(searchPage([MARKETS[3], MARKETS[3]]))!.skipped).toBe(2);
  });
  it("gives an empty list for a page that says it found nothing, and null for a page it does not know", () => {
    expect(parseMarketSearch(searchPage([]))).toEqual({ markets: [], skipped: 0 });
    expect(parseMarketSearch("<html><body>Wartungsarbeiten</body></html>")).toBeNull();
    expect(parseMarketSearch("")).toBeNull();
  });
  it("keeps a market without a usable position in the list (not on the route) and drops coordinates outside Germany", () => {
    const m = parseMarketSearch(
      searchPage([
        { ...MARKETS[0], lat: undefined, lng: undefined },
        { ...MARKETS[1], lat: "0.5", lng: "0.5" },
      ]),
    )!.markets;
    expect(m).toHaveLength(2);
    for (const x of m) expect(x.lat).toBeUndefined();
  });
  it("takes each market once and cleans hostile text (tags, line breaks, pipes stay text)", () => {
    const evil = {
      ...MARKETS[0],
      name: "<script>x</script>Markt | [[Link]]\n# Kopf",
      address: "Weg 1\n, 50667 <b>Stadt</b>",
    };
    const m = parseMarketSearch(searchPage([evil, evil, MARKETS[1]]))!.markets;
    expect(m.map((x) => x.id)).toEqual(["700101", "700102"]);
    expect(m[0].label).not.toMatch(/[<>\n]/);
    expect(m[0].name).not.toMatch(/<|\n/);
  });
  it("accepts only digits as an id, so nothing else reaches an address", () => {
    const html = searchPage([{ ...MARKETS[0], id: "70010x" }, MARKETS[1]]);
    expect(parseMarketSearch(html)!.markets.map((m) => m.id)).toEqual(["700102"]);
  });
});

describe("EDEKA market search page, shape of 15.12.2026 (offer link only, far behind the start of the result)", () => {
  const shop = {
    id: "810001",
    name: "EDEKA Musterladen",
    address: "Beispielweg 1, 12345 Musterstadt",
    lat: "51.1",
    lng: "10.2",
    offers: true,
  };
  const other = {
    id: "810002",
    name: "Probeladen",
    address: "Testgasse 2, 12346 Musterstadt",
    lat: "51.2",
    lng: "10.3",
    offers: true,
  };
  it("reads id, name, address and position of each result from its own part, with the offer link 20 KB behind the start", () => {
    const html = newShapePage([shop, other]);
    expect(html).not.toContain('/maerkte/810001/"');
    const { markets, skipped } = parseMarketSearch(html)!;
    expect(skipped).toBe(0);
    expect(markets).toEqual([
      {
        chain: "edeka",
        id: "810001",
        label: "EDEKA Musterladen, Beispielweg 1, 12345 Musterstadt",
        name: "EDEKA Musterladen",
        street: "Beispielweg 1",
        zip: "12345",
        town: "Musterstadt",
        lat: 51.1,
        lon: 10.2,
      },
      expect.objectContaining({ id: "810002", name: "Probeladen", lat: 51.2, lon: 10.3 }),
    ]);
  });
  it("counts a result without an offer link as skipped and takes an id once; also with a trailing slash on the link", () => {
    const html = newShapePage([shop, { ...other, offers: false }, shop]);
    expect(parseMarketSearch(html)).toMatchObject({ skipped: 1 });
    expect(parseMarketSearch(html)!.markets.map((m) => m.id)).toEqual(["810001"]);
    const slash = newShapePage([shop]).replace('/angebote"', '/angebote/"');
    expect(parseMarketSearch(slash)!.markets.map((m) => m.id)).toEqual(["810001"]);
  });
  it("does not read the offer link of a link that is not one (other digits count, other ending)", () => {
    const bad = newShapePage([shop]).replace("/maerkte/810001/angebote", "/maerkte/810001/angebotex");
    expect(parseMarketSearch(bad)).toEqual({ markets: [], skipped: 1 });
  });
  it("cuts a result at its own panel: the last result takes no offer link from the footer behind the list", () => {
    const html = newShapePage([{ ...shop, offers: false }]).replace(
      "</body>",
      '<footer><a href="/maerkte/123456/angebote">x</a></footer></body>',
    );
    expect(html).toContain("/maerkte/123456/angebote");
    expect(parseMarketSearch(html)).toEqual({ markets: [], skipped: 1 });
  });
  it("finds an offer link 50 KB behind the start of the result, inside its panel", () => {
    expect(parseMarketSearch(newShapePage([shop], 50_000))!.markets.map((m) => m.id)).toEqual(["810001"]);
  });
  it("lists a market whose id an earlier skipped result (old market link, no offer link) also had", () => {
    const old = '<li id="results-x"><disclosure-panel><a href="/maerkte/810001/">Seite</a></disclosure-panel></li>';
    const html = newShapePage([shop]).replace("<ul ", `<ul `).replace("</ul>", `${old}</ul>`);
    const swapped = html.replace(old, "").replace('<li id="results-0', old + '<li id="results-0');
    expect(parseMarketSearch(swapped)).toMatchObject({ skipped: 1 });
    expect(parseMarketSearch(swapped)!.markets.map((m) => m.id)).toEqual(["810001"]);
  });
  it("reads hostile tags in bounded time (many attributes without a closing bracket, many openers)", () => {
    const evil = (open: string): string =>
      newShapePage([{ ...shop, offers: true, lat: undefined }]).replace(
        "</disclosure-panel>",
        `${open}</disclosure-panel>`,
      );
    const t0 = Date.now();
    parseMarketSearch(evil("<map-marker " + ' lat="1"'.repeat(20_000)));
    parseMarketSearch(evil('<map-marker lat="1" '.repeat(5_000)));
    parseMarketSearch(evil("<address ".repeat(10_000)));
    parseMarketSearch(evil('<address class="' + "a".repeat(60_000)));
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("stays bounded: a part far longer than the bound is cut, its late link is not found", () => {
    expect(parseMarketSearch(newShapePage([shop], 100_000))).toEqual({ markets: [], skipped: 1 });
  });
});

describe("EDEKA find markets", () => {
  it("asks the search page once for the typed postcode and gives the markets", async () => {
    const { get, calls } = fakeGet({ [searchPath("50667")]: searchPage() }, ORIGIN);
    const out = await findEdekaMarkets({ zip: "50667" }, get);
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}/maerkte/suche/?suchbegriff=50667`]);
    expect(out.markets).toHaveLength(2);
    expect(out.skipped).toBe(2);
  });
  it("sends a typed place as text, encoded, and nothing that is not a letter, digit, space or hyphen", async () => {
    expect(searchTerm("  Bad  Beispiel-Stadt; DROP/../ ")).toBe("Bad Beispiel-Stadt DROP");
    expect(searchPath("Köln Süd")).toBe("/maerkte/suche/?suchbegriff=K%C3%B6ln%20S%C3%BCd");
    const { get, calls } = fakeGet({}, ORIGIN);
    await findEdekaMarkets({ town: "Köln & Co" }, get).catch(() => undefined);
    expect(calls[0].url).toBe(`${ORIGIN}/maerkte/suche/?suchbegriff=K%C3%B6ln%20Co`);
  });
  it("sends no request for a text without a usable character", async () => {
    const { get, calls } = fakeGet({}, ORIGIN);
    expect(await findEdekaMarkets({ town: "///" }, get)).toEqual({ markets: [] });
    expect(await findEdekaMarkets({}, get)).toEqual({ markets: [] });
    expect(calls).toHaveLength(0);
  });
  it("throws PageChanged for a page it does not know and passes a refusal on", async () => {
    const odd = fakeGet({ [searchPath("50667")]: "<html>neu</html>" }, ORIGIN);
    await expect(findEdekaMarkets({ zip: "50667" }, odd.get)).rejects.toBeInstanceOf(PageChanged);
    const gone = fakeGet({}, ORIGIN);
    await expect(findEdekaMarkets({ zip: "50667" }, gone.get)).rejects.toBeInstanceOf(PageChanged);
    const blocked = fakeGet({ [searchPath("50667")]: new FetchFailure("blocked", "403") }, ORIGIN);
    await expect(findEdekaMarkets({ zip: "50667" }, blocked.get)).rejects.toMatchObject({ kind: "blocked" });
  });
  it("is the chain's market search, for a chain that needs a market and has no radius search", () => {
    expect(edeka).toMatchObject({ id: "edeka", needsMarket: true, noRadius: true, hosts: ["www.edeka.de"] });
    expect(typeof edeka.findMarkets).toBe("function");
    expect("fetchRegular" in edeka).toBe(false);
  });
});
