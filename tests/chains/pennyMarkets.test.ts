import { describe, expect, it } from "vitest";
import { findPennyMarkets } from "../../src/chains/penny";
import { parseMarkets } from "../../src/chains/pennyMarkets";
import { FetchFailure, PageChanged } from "../../src/chains/types";
import { failedOutcome } from "../../src/fetchStatus";
import { fakeGet } from "./fakeGet";
import { marketList } from "./pennyFixtures";

const ORIGIN = "https://www.penny.de";

describe("markets", () => {
  const list = marketList([
    { id: "100001", street: "Beispielstraße 1", zip: "50668", city: "Köln" },
    { id: "270001", street: "Weg 2", zip: "50667", city: "Köln", region: "99Z-02-02" },
  ]);

  it("keeps id, region, postcode, town and a label, and nothing else", () => {
    const m = parseMarkets(list)!;
    expect(m).toHaveLength(2);
    expect(m[0]).toEqual({
      chain: "penny",
      id: "100001",
      label: "Penny Beispielstraße 1, Beispielstraße 1, 50668 Köln",
      name: "Penny Beispielstraße 1",
      street: "Beispielstraße 1",
      zip: "50668",
      town: "Köln",
      region: "99Z-01-01",
      lat: 50.1,
      lon: 7.1,
    });
    expect(JSON.stringify(m)).not.toMatch(/latitude|opening|wawi/);
  });

  it("keeps the coordinates of the list (strings of 5 decimals) and nothing for a missing, hostile or foreign one", () => {
    const m = parseMarkets(
      marketList([
        { id: "11111", zip: "50668", city: "Köln", lat: "53.03672", lng: "8.64581" },
        { id: "22222", zip: "50668", city: "Köln", lat: "", lng: "" },
        { id: "33333", zip: "50668", city: "Köln", lat: "NaN", lng: "Infinity" },
        { id: "44444", zip: "50668", city: "Köln", lat: "1e308", lng: "1e308" },
        { id: "55555", zip: "50668", city: "Köln", lat: "48.85", lng: "2.35" },
        { id: "66666", zip: "50668", city: "Köln", lat: 50.93801234, lng: 6.9560123 },
        { id: "77777", zip: "50668", city: "Köln", lat: ["50.9"], lng: { x: 1 } },
      ]),
    )!;
    expect(m.map((x) => [x.lat, x.lon])).toEqual([
      [53.03672, 8.64581],
      [undefined, undefined],
      [undefined, undefined],
      [undefined, undefined],
      [undefined, undefined],
      [50.93801, 6.95601],
      [undefined, undefined],
    ]);
  });

  it("keeps next week's region only when it differs and is valid", () => {
    const m = parseMarkets(
      marketList([
        { id: "11111", zip: "50668", city: "Köln", nextRegion: "99Z-03-03" },
        { id: "22222", zip: "50668", city: "Köln", nextRegion: "99Z-01-01" },
        { id: "33333", zip: "50668", city: "Köln", nextRegion: "../x" },
      ]),
    )!;
    expect(m.map((x) => x.nextRegion)).toEqual(["99Z-03-03", undefined, undefined]);
  });

  it("skips markets with an id or region that could not be put into an address, and repeated ids", () => {
    const text = marketList([
      { id: "100001", zip: "50668", city: "Köln" },
      { id: "100001", zip: "50668", city: "Doppelt" },
      { id: "12/../x", zip: "50668", city: "Köln" },
      { id: "55555", zip: "50668", city: "Köln", region: "../../admin" },
      { id: "66666", zip: "50668", city: "Köln", region: "a b" },
      { id: "77777", zip: "5066", city: "Köln", region: "99Z-01-01" },
    ]);
    const m = parseMarkets(text)!;
    expect(m.map((x) => x.id)).toEqual(["100001", "77777"]);
    expect(m[1].zip).toBeUndefined();
  });

  it("gives null for text that is no list, or a list without one valid market", () => {
    expect(parseMarkets("<html>")).toBeNull();
    expect(parseMarkets("{}")).toBeNull();
    expect(parseMarkets('[1,null,"x"]')).toBeNull();
    expect(parseMarkets("[]")).toBeNull();
    // renamed fields: nothing valid
    expect(parseMarkets('[{"id":"100001","region":"99Z-01-01","zip":"50668"}]')).toBeNull();
  });

  it("searches the list on the user's postcode without sending it", async () => {
    const fake = fakeGet({ "/.rest/market": list }, ORIGIN);
    const found = (await findPennyMarkets({ zip: "50668" }, fake.get)).markets;
    expect(found.map((m) => m.id)).toEqual(["100001", "270001"]);
    expect(fake.calls.map((c) => c.url)).toEqual([`${ORIGIN}/.rest/market`]);
  });

  it("makes no request without a postcode or town", async () => {
    const fake = fakeGet({}, ORIGIN);
    expect(await findPennyMarkets({}, fake.get)).toEqual({ markets: [] });
    expect(await findPennyMarkets({ zip: " " }, fake.get)).toEqual({ markets: [] });
    expect(fake.calls).toHaveLength(0);
  });

  it("gives no markets for a query that fits none, but the list was read", async () => {
    const fake = fakeGet({ "/.rest/market": list }, ORIGIN);
    expect(await findPennyMarkets({ zip: "80331" }, fake.get)).toEqual({ markets: [] });
  });

  it("is a changed page, not an empty result, for a list that is not there, not a list or has no valid market", async () => {
    const bad = ["<html>", "{}", "[]", '[{"wwIdent":"1"}]'];
    for (const text of bad) {
      const fake = fakeGet({ "/.rest/market": text }, ORIGIN);
      await expect(findPennyMarkets({ zip: "50668" }, fake.get)).rejects.toBeInstanceOf(PageChanged);
    }
    // not 200 (the fake answers 404 for an address it does not know)
    await expect(findPennyMarkets({ zip: "50668" }, fakeGet({}, ORIGIN).get)).rejects.toBeInstanceOf(PageChanged);
    expect(failedOutcome(new PageChanged("Penny: x"), [])).toMatchObject({ status: "changed", note: "Penny: x" });
  });

  it("hands on the hint for a town that exists in several postcode regions", async () => {
    const fake = fakeGet(
      {
        "/.rest/market": marketList([
          { id: "100001", zip: "23730", city: "Neustadt" },
          { id: "100002", zip: "67433", city: "Neustadt" },
        ]),
      },
      ORIGIN,
    );
    expect(await findPennyMarkets({ town: "Neustadt" }, fake.get)).toMatchObject({ ambiguous: true });
    expect((await findPennyMarkets({ town: "Neustadt", zip: "67433" }, fake.get)).markets.map((m) => m.id)).toEqual([
      "100002",
    ]);
  });

  it("lets a refusal through", async () => {
    const fake = fakeGet({ "/.rest/market": new FetchFailure("blocked", "no") }, ORIGIN);
    await expect(findPennyMarkets({ zip: "50668" }, fake.get)).rejects.toMatchObject({ kind: "blocked" });
  });
});
