import { describe, expect, it } from "vitest";
import { findPennyMarkets } from "../../src/chains/penny";
import { parseMarkets } from "../../src/chains/pennyMarkets";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { marketList } from "./pennyFixtures";

const ORIGIN = "https://www.penny.de";

describe("markets", () => {
  const list = marketList([
    { id: "1930734", street: "Eigelstein 1", zip: "50668", city: "Köln" },
    { id: "270001", street: "Weg 2", zip: "50667", city: "Köln", region: "15A-04-80" },
  ]);

  it("keeps id, region, postcode, town and a label, and nothing else", () => {
    const m = parseMarkets(list);
    expect(m).toHaveLength(2);
    expect(m[0]).toEqual({
      chain: "penny",
      id: "1930734",
      label: "Penny Eigelstein 1, Eigelstein 1, 50668 Köln",
      zip: "50668",
      town: "Köln",
      region: "15A-02-35",
    });
    expect(JSON.stringify(m)).not.toMatch(/latitude|opening|wawi/);
  });

  it("keeps next week's region only when it differs and is valid", () => {
    const m = parseMarkets(
      marketList([
        { id: "11111", zip: "50668", city: "Köln", nextRegion: "15B-01-01" },
        { id: "22222", zip: "50668", city: "Köln", nextRegion: "15A-02-35" },
        { id: "33333", zip: "50668", city: "Köln", nextRegion: "../x" },
      ]),
    );
    expect(m.map((x) => x.nextRegion)).toEqual(["15B-01-01", undefined, undefined]);
  });

  it("skips markets with an id or region that could not be put into an address, and repeated ids", () => {
    const text = marketList([
      { id: "1930734", zip: "50668", city: "Köln" },
      { id: "1930734", zip: "50668", city: "Doppelt" },
      { id: "12/../x", zip: "50668", city: "Köln" },
      { id: "55555", zip: "50668", city: "Köln", region: "../../admin" },
      { id: "66666", zip: "50668", city: "Köln", region: "a b" },
      { id: "77777", zip: "5066", city: "Köln", region: "15A-02-35" },
    ]);
    const m = parseMarkets(text);
    expect(m.map((x) => x.id)).toEqual(["1930734", "77777"]);
    expect(m[1].zip).toBeUndefined();
  });

  it("gives none for text that is no list", () => {
    expect(parseMarkets("<html>")).toEqual([]);
    expect(parseMarkets("{}")).toEqual([]);
    expect(parseMarkets('[1,null,"x"]')).toEqual([]);
  });

  it("searches the list on the user's postcode without sending it", async () => {
    const fake = fakeGet({ "/.rest/market": list }, ORIGIN);
    const found = await findPennyMarkets({ zip: "50668" }, fake.get);
    expect(found.map((m) => m.id)).toEqual(["1930734", "270001"]);
    expect(fake.calls.map((c) => c.url)).toEqual([`${ORIGIN}/.rest/market`]);
  });

  it("makes no request without a postcode or town, and gives none for a list that is not there", async () => {
    const fake = fakeGet({}, ORIGIN);
    expect(await findPennyMarkets({}, fake.get)).toEqual([]);
    expect(await findPennyMarkets({ zip: " " }, fake.get)).toEqual([]);
    expect(fake.calls).toHaveLength(0);
    expect(await findPennyMarkets({ zip: "50668" }, fake.get)).toEqual([]);
  });

  it("lets a refusal through", async () => {
    const fake = fakeGet({ "/.rest/market": new FetchFailure("blocked", "no") }, ORIGIN);
    await expect(findPennyMarkets({ zip: "50668" }, fake.get)).rejects.toMatchObject({ kind: "blocked" });
  });
});
