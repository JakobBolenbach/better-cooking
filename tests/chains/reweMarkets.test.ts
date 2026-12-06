import { describe, expect, it } from "vitest";
import { findReweMarkets, parseMarkets } from "../../src/chains/reweMarkets";
import { FetchFailure, PageChanged } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { marketsAnswer, oneMarket } from "./reweFixtures";

const ORIGIN = "https://www.rewe.de";
const PATH = (zip: string) => `/shop/api/marketselection/zipcodes/${zip}/services/pickup`;

describe("parseMarkets", () => {
  it("reads id, name, address and position of every market, in the order of the answer", () => {
    const read = parseMarkets(marketsAnswer())!;
    expect(read.skipped).toBe(0);
    expect(read.markets).toHaveLength(3);
    expect(read.markets[0]).toEqual({
      chain: "rewe",
      id: "4300101",
      label: "REWE Markt, Musterweg 1, 50667 Beispielstadt / Mitte",
      name: "REWE Markt",
      street: "Musterweg 1",
      zip: "50667",
      town: "Beispielstadt / Mitte",
      lat: 50.91,
      lon: 6.91,
    });
  });
  it("puts a house number after the street when the service gives one", () => {
    const read = parseMarkets(marketsAnswer([oneMarket({ street: "Testallee", houseNumber: "7a" })]))!;
    expect(read.markets[0].street).toBe("Testallee 7a");
  });
  it("counts an entry without a usable id as left out, and lists a market once", () => {
    const body = marketsAnswer([
      oneMarket(),
      oneMarket({ wwIdent: null }),
      oneMarket({ wwIdent: "../x" }),
      oneMarket(),
    ]);
    const read = parseMarkets(body)!;
    expect(read.markets.map((m) => m.id)).toEqual(["4300104"]);
    expect(read.skipped).toBe(2);
  });
  it("keeps the market without a position outside Germany off the route, not out of the list", () => {
    const read = parseMarkets(marketsAnswer([oneMarket({ latitude: "0", longitude: "0" })]))!;
    expect(read.markets).toHaveLength(1);
    expect(read.markets[0].lat).toBeUndefined();
  });
  it("makes hostile text one plain line and keeps no other field", () => {
    const read = parseMarkets(
      marketsAnswer([oneMarket({ displayName: "REWE <b>Markt</b>\n# [[x]]", city: "Stadt‮", street: "Weg\r\n1" })]),
    )!;
    const m = read.markets[0];
    expect(m.name).toBe("REWE Markt # [[x]]");
    expect(JSON.stringify(m)).not.toMatch(/[\n\r‮<]/);
    expect(Object.keys(m).sort()).toEqual(["chain", "id", "label", "lat", "lon", "name", "street", "town", "zip"]);
  });
  it("is null for text that is not a list: another shape, not JSON, a web page", () => {
    expect(parseMarkets("{}")).toBeNull();
    expect(parseMarkets('{"markets": []}')).toBeNull();
    expect(parseMarkets("<html>")).toBeNull();
    expect(parseMarkets("")).toBeNull();
  });
  it("gives an empty list for an empty answer", () => {
    expect(parseMarkets("[]")).toEqual({ markets: [], skipped: 0 });
  });
});

describe("findReweMarkets", () => {
  it("asks once, for the postcode, and returns the markets", async () => {
    const { get, calls } = fakeGet({ [PATH("50667")]: marketsAnswer() }, ORIGIN);
    const found = await findReweMarkets({ zip: "50667" }, get);
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${PATH("50667")}`]);
    expect(found.markets).toHaveLength(3);
    expect(found.skipped).toBeUndefined();
  });
  it("sends nothing without a five digit postcode and asks the user for one", async () => {
    for (const query of [{}, { town: "Beispielstadt" }, { zip: "506" }, { zip: "../../x" }]) {
      const { get, calls } = fakeGet({}, ORIGIN);
      expect(await findReweMarkets(query, get)).toEqual({ markets: [], ambiguous: true });
      expect(calls).toEqual([]);
    }
  });
  it("says how many entries were left out", async () => {
    const { get } = fakeGet({ [PATH("50667")]: marketsAnswer([oneMarket(), oneMarket({ wwIdent: 5 })]) }, ORIGIN);
    expect((await findReweMarkets({ zip: "50667" }, get)).skipped).toBe(1);
  });
  it("takes a postcode without markets (404) as no market", async () => {
    const { get } = fakeGet({}, ORIGIN);
    expect(await findReweMarkets({ zip: "50667" }, get)).toEqual({ markets: [] });
  });
  it("is blocked for a web page where JSON is expected (a challenge with status 200), and changed for JSON of another shape", async () => {
    const page = fakeGet({ [PATH("50667")]: "<html><title>Just a moment...</title></html>" }, ORIGIN);
    await expect(findReweMarkets({ zip: "50667" }, page.get)).rejects.toMatchObject({ kind: "blocked" });
    const other = fakeGet({ [PATH("50667")]: '{"error":"x"}' }, ORIGIN);
    await expect(findReweMarkets({ zip: "50667" }, other.get)).rejects.toBeInstanceOf(PageChanged);
  });
  it("lets a refusal of the guarded fetch end the search", async () => {
    const { get } = fakeGet({ [PATH("50667")]: new FetchFailure("blocked", "403") }, ORIGIN);
    await expect(findReweMarkets({ zip: "50667" }, get)).rejects.toMatchObject({ kind: "blocked" });
  });
});
