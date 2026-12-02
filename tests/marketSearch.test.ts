import { describe, expect, it } from "vitest";
import { marketRank, MAX_MARKETS_PER_CHAIN, searchMarkets, townKey } from "../src/marketSearch";
import type { Market } from "../src/chains/types";

const m = (id: string, zip: string | undefined, town: string | undefined, label = `Penny ${id}`): Market => ({
  chain: "penny",
  id,
  label,
  ...(zip ? { zip } : {}),
  ...(town ? { town } : {}),
});

const LIST: Market[] = [
  m("a", "50668", "Köln", "Penny B-Straße"),
  m("b", "50668", "Köln", "Penny A-Straße"),
  m("c", "50667", "Köln"),
  m("d", "50999", "Köln-Rodenkirchen"),
  m("e", "50321", "Brühl"),
  m("f", "51105", "Köln"),
  m("g", "50100", "Elsdorf"),
  m("h", "80331", "München"),
  m("i", undefined, undefined),
];

describe("marketRank", () => {
  it("ranks same postcode, same town, same first 3 digits, same first 2 digits", () => {
    expect(marketRank(LIST[0], { zip: "50668" })).toBe(0);
    expect(marketRank(m("x", "50999", "Köln"), { zip: "50668", town: "Köln" })).toBe(1);
    // the same town name in another postcode region (the second digit pair differs) is not the town
    expect(marketRank(LIST[5], { zip: "50668", town: "Köln" })).toBeUndefined();
    expect(marketRank(LIST[2], { zip: "50668" })).toBe(2);
    expect(marketRank(LIST[4], { zip: "50668" })).toBe(3);
    expect(marketRank(LIST[7], { zip: "50668" })).toBeUndefined();
    expect(marketRank(LIST[8], { zip: "50668", town: "Köln" })).toBeUndefined();
  });

  it("folds case, accents and punctuation of the town", () => {
    expect(marketRank(m("x", "50667", "Köln"), { town: "koeln" })).toBe(1);
    expect(marketRank(m("x", "50667", "Köln"), { town: " KÖLN. " })).toBe(1);
  });

  it("takes a postcode typed in part as the same postcode for the markets that start with it", () => {
    expect(marketRank(LIST[0], { zip: "506" })).toBe(0);
    expect(marketRank(LIST[4], { zip: "506" })).toBeUndefined();
    expect(marketRank(LIST[0], { zip: "5" })).toBeUndefined();
    expect(marketRank(LIST[0], { zip: "50 668" })).toBe(0);
    expect(marketRank(LIST[0], { zip: "abc" })).toBeUndefined();
  });
});

describe("searchMarkets", () => {
  it("reads a district behind the town name as the town", () => {
    expect(marketRank(m("x", "51107", "Köln-Ostheim"), { town: "Köln" })).toBe(1);
    expect(marketRank(m("x", "10967", "Berlin (Neukölln)"), { town: "berlin" })).toBe(1);
    expect(marketRank(m("x", "50667", "Köln"), { town: "Köln-Ostheim" })).toBe(1);
    expect(marketRank(m("x", "50667", "Kölnbach"), { town: "Köln" })).toBeUndefined();
  });

  it("puts the nearer postcodes first when a town has more markets than are shown", () => {
    const city = Array.from({ length: 25 }, (_, i) => m(`k${i}`, `${50000 + i * 40}`, "Köln", `Penny Am Tell ${i}`));
    const near = m("near", "50672", "Köln", "Penny Zuletzt");
    const district = m("district", "50674", "Köln-Neustadt", "Penny Zzz");
    const far = m("far", "59999", "Köln", "Penny Aaa");
    const found = searchMarkets([...city, far, district, near], { zip: "50667", town: "Köln" }).markets.map(
      (x) => x.id,
    );
    expect(found.slice(0, 2)).toEqual(["near", "district"]);
    expect(found).toHaveLength(MAX_MARKETS_PER_CHAIN);
    expect(found).not.toContain("far");
  });

  it("sorts by rank, then by label", () => {
    const found = searchMarkets(LIST, { zip: "50668", town: "Köln" }).markets.map((x) => x.id);
    expect(found).toEqual(["b", "a", "c", "d", "e", "g"]);
  });

  it("finds by town alone", () => {
    expect(searchMarkets(LIST, { town: "Köln" }).markets.map((x) => x.id)).toEqual(["b", "a", "c", "d", "f"]);
  });

  it("gives at most 10 per chain by default, or the number asked for", () => {
    const many = Array.from({ length: 30 }, (_, i) => m(`m${String(i).padStart(2, "0")}`, "50668", "Köln"));
    expect(searchMarkets(many, { zip: "50668" }).markets).toHaveLength(MAX_MARKETS_PER_CHAIN);
    expect(MAX_MARKETS_PER_CHAIN).toBe(10);
    expect(searchMarkets(many, { zip: "50668" }, 3).markets).toHaveLength(3);
    expect(searchMarkets(many, { zip: "50668" }, 0).markets).toEqual([]);
  });

  it("gives none for an empty query, and does not change the list", () => {
    const copy = [...LIST];
    expect(searchMarkets(LIST, {}).markets).toEqual([]);
    expect(searchMarkets(LIST, { zip: "", town: "  " }).markets).toEqual([]);
    expect(LIST).toEqual(copy);
  });
});

// Spellings as Penny's real market list writes them (postcode region in the second part): the list says only "Frankfurt" for Frankfurt (Oder)
// and Frankfurt am Main, and only "Neustadt" for three towns; districts and rivers come as "Frankfurt-Unterliederbach", "Hamm a. d. Sieg".
const REAL: Market[] = [
  m("f1", "15236", "Frankfurt", "Penny Oder"),
  m("f2", "60311", "Frankfurt", "Penny Main A"),
  m("f3", "65929", "Frankfurt-Unterliederbach", "Penny Main B"),
  m("n1", "23730", "Neustadt", "Penny Holstein"),
  m("n2", "67433", "Neustadt", "Penny Weinstrasse"),
  m("n3", "93333", "Neustadt", "Penny Donau"),
  m("n4", "23701", "Eutin", "Penny Eutin"),
  m("h1", "06108", "Halle", "Penny Halle"),
  m("h2", "06112", "Halle", "Penny Halle 2"),
  m("b1", "61118", "Bad Vilbel", "Penny Vilbel"),
  m("b2", "61350", "Bad Homburg", "Penny Homburg"),
  m("s1", "57537", "Hamm a. d. Sieg", "Penny Hamm"),
  m("s2", "59063", "Hamm", "Penny Hamm Mitte"),
  m("s3", "84072", "Au i. d. Hallertau", "Penny Au"),
];

describe("townKey", () => {
  it("drops district, river and region suffixes", () => {
    const cases: [string, string][] = [
      ["Frankfurt am Main", "frankfurt"],
      ["Frankfurt (Oder)", "frankfurt"],
      ["Frankfurt (Main)", "frankfurt"],
      ["Frankfurt-Unterliederbach", "frankfurt"],
      ["Frankfurt / Höchst", "frankfurt"],
      ["Neustadt a. d. Weinstraße", "neustadt"],
      ["Neustadt/Aisch", "neustadt"],
      ["Hamm a. d. Sieg", "hamm"],
      ["Au i. d. Hallertau", "au"],
      ["Biberach an der Riss", "biberach"],
      ["Halle (Saale)", "halle"],
      ["Bad Vilbel", "bad vilbel"],
      ["Bad Homburg v. d. Höhe", "bad homburg"],
      ["Köln", "koln"],
      ["", ""],
    ];
    for (const [town, key] of cases) expect(townKey(town)).toBe(key);
  });
});

describe("real town spellings", () => {
  it("finds a market written without the suffix for a query with one, without postcode", () => {
    expect(
      searchMarkets(REAL, { town: "Frankfurt am Main" })
        .markets.map((x) => x.id)
        .sort(),
    ).toEqual(["f1", "f2", "f3"]);
    expect(searchMarkets(REAL, { town: "Frankfurt (Oder)" }).markets.map((x) => x.id)).toContain("f1");
    expect(searchMarkets(REAL, { town: "Halle (Saale)" }).markets.map((x) => x.id)).toEqual(["h1", "h2"]);
    expect(
      searchMarkets(REAL, { town: "Hamm" })
        .markets.map((x) => x.id)
        .sort(),
    ).toEqual(["s1", "s2"]);
    expect(searchMarkets(REAL, { town: "bad vilbel" }).markets.map((x) => x.id)).toEqual(["b1"]);
    expect(searchMarkets(REAL, { town: "Bad" }).markets).toEqual([]);
  });

  it("flags a town name that exists in several postcode regions, only without a postcode", () => {
    expect(searchMarkets(REAL, { town: "Frankfurt am Main" }).ambiguous).toBe(true);
    expect(searchMarkets(REAL, { town: "Neustadt" }).ambiguous).toBe(true);
    expect(searchMarkets(REAL, { town: "Halle" }).ambiguous).toBeUndefined();
    expect(searchMarkets(REAL, { town: "Bad Vilbel" }).ambiguous).toBeUndefined();
    expect(searchMarkets(REAL, { town: "Neustadt", zip: "67433" }).ambiguous).toBeUndefined();
    expect(searchMarkets(REAL, { zip: "67433" }).ambiguous).toBeUndefined();
  });

  it("counts the town only together with the postcode region", () => {
    const ids = (q: { zip?: string; town?: string }) => searchMarkets(REAL, q).markets.map((x) => x.id);
    // Neustadt in Holstein: the Neustadt markets of other regions do not come before the neighbours of 23730
    expect(ids({ zip: "23730", town: "Neustadt" })).toEqual(["n1", "n4"]);
    expect(ids({ zip: "67433", town: "Neustadt" })).toEqual(["n2"]);
    // Frankfurt (Oder): only the market of 15xxx is in the town rank
    expect(ids({ zip: "15230", town: "Frankfurt (Oder)" })).toEqual(["f1"]);
    expect(ids({ zip: "60311", town: "Frankfurt am Main" })).toEqual(["f2"]);
    expect(marketRank(REAL[1], { zip: "15230", town: "Frankfurt" })).toBeUndefined();
    expect(marketRank(REAL[3], { zip: "23730", town: "Neustadt" })).toBe(0);
    expect(marketRank(REAL[4], { zip: "23730", town: "Neustadt" })).toBeUndefined();
  });

  it("applies the region rule to a postcode typed in part (2 to 4 digits)", () => {
    expect(marketRank(REAL[4], { zip: "23", town: "Neustadt" })).toBeUndefined();
    expect(marketRank(REAL[3], { zip: "23", town: "Neustadt" })).toBe(0);
    expect(marketRank(REAL[4], { zip: "6", town: "Neustadt" })).toBe(1);
  });
});

describe("searchMarkets with a town of several words and no postcode (issue #289)", () => {
  const mk = (id: string, zip: string, town: string): Market => m(id, zip, town);

  it('finds markets that say only "Berlin", "Hamm" or "Halle" for "Berlin Spandau", "Hamm Mitte", "Halle Saale"', () => {
    const list = [
      mk("1", "13581", "Berlin"),
      mk("2", "59063", "Hamm"),
      mk("3", "06108", "Halle"),
      mk("4", "80331", "München"),
    ];
    expect(searchMarkets(list, { town: "Hamm Mitte" }).markets.map((x) => x.id)).toEqual(["2"]);
    expect(searchMarkets(list, { town: "Halle Saale" })).toEqual({ markets: [list[2]] });
    expect(searchMarkets(list, { town: "Berlin Spandau" }).markets.map((x) => x.id)).toEqual(["1"]);
  });

  it("prefers the market whose town as written has the typed words, and keeps Frankfurt (Oder) apart from Frankfurt am Main", () => {
    const list = [
      mk("a", "13581", "Berlin-Spandau"),
      mk("b", "12347", "Berlin"),
      mk("c", "15230", "Frankfurt (Oder)"),
      mk("d", "60314", "Frankfurt am Main"),
    ];
    // The loose Berlin market of another postcode region is shown behind the exact one, and the user is asked for the postcode.
    expect(searchMarkets(list, { town: "Berlin Spandau" })).toEqual({ markets: [list[0], list[1]], ambiguous: true });
    expect(searchMarkets(list, { town: "Frankfurt Oder" })).toEqual({ markets: [list[2]] });
  });

  it("says ambiguous when a district name only fits markets that name the town alone in several regions", () => {
    const list = [mk("a", "15230", "Frankfurt"), mk("b", "60314", "Frankfurt")];
    expect(searchMarkets(list, { town: "Frankfurt Oder" })).toEqual({ markets: list, ambiguous: true });
    const berlin = [mk("a", "10115", "Berlin"), mk("b", "12347", "Berlin"), mk("c", "13581", "Berlin")];
    expect(searchMarkets(berlin, { town: "Berlin Spandau" }).ambiguous).toBe(true);
    expect(searchMarkets(berlin, { zip: "135", town: "Berlin Spandau" }).ambiguous).toBeUndefined();
  });

  it("does not match a town by the start of a word, and drops a market with a district of its own the query lacks", () => {
    const list = [mk("a", "46499", "Hamminkeln"), mk("b", "59065", "Hamm-Bockum-Hövel")];
    expect(searchMarkets(list, { town: "Hamm Mitte" }).markets).toEqual([]);
    expect(marketRank(mk("x", "46499", "Hamminkeln"), { town: "Hamm Mitte" })).toBeUndefined();
  });

  it("keeps a market whose extra words are only the river or region suffix of its own town, behind bare and exact ones", () => {
    const list = [
      mk("main", "65933", "Frankfurt am Main"),
      mk("griesheim", "65933", "Frankfurt am Main Griesheim"),
      mk("saale", "06108", "Halle (Saale)"),
      mk("neustadt", "06124", "Halle (Saale) Neustadt"),
      mk("sieg", "57577", "Hamm a. d. Sieg"),
    ];
    // The store files of a chain write only the town ("Frankfurt am Main"): the district typed by the user is not in them.
    expect(searchMarkets(list, { town: "Frankfurt Griesheim" }).markets.map((x) => x.id)).toEqual([
      "griesheim",
      "main",
    ]);
    expect(searchMarkets(list, { town: "Halle Neustadt" }).markets.map((x) => x.id)).toEqual(["neustadt", "saale"]);
    expect(searchMarkets([list[0]], { town: "Frankfurt Griesheim" })).toEqual({ markets: [list[0]] });
    expect(searchMarkets([list[4]], { town: "Hamm Mitte" }).markets).toEqual([list[4]]);
    // Frankfurt (Oder) typed in full still keeps the one on the Main away once a market names it.
    const both = [mk("o", "15230", "Frankfurt (Oder)"), mk("m", "60314", "Frankfurt am Main")];
    expect(searchMarkets(both, { town: "Frankfurt Oder" }).markets.map((x) => x.id)).toEqual(["o"]);
  });

  it("shows the exact district first, then the loose markets near it, for Berlin Spandau with the full real Penny distribution", () => {
    // All 74 Berlin markets of the real Penny list (id, postcode, town as written): 64 say only "Berlin", one says "Berlin-Spandau".
    const only =
      `10245 10315 10317 10318 10319 10405 10409 10551 10557 10559 10585 10625 10709 10781 10823 10827 10967 10999 12051 12101 12107 12167 12203 12207 12249 12347 12349 12351 12487 12524 12555 12557 12559 12621 12623 12627 12685 12687 13059 13127 13156 13189 13189 13347 13347 13353 13353 13355 13359 13407 13409 13409 13437 13437 13439 13467 13503 13581 13585 13587 13589 13593 13595 14059`.split(
        " ",
      );
    const districts: [string, string][] = [
      ["13057", "Berlin-Hohenschönhausen"],
      ["12055", "Berlin-Neukölln"],
      ["12053", "Berlin-Neukölln"],
      ["12683", "Berlin-Biesdorf"],
      ["12109", "Berlin-Mariendorf"],
      ["12619", "Berlin-Hellersdorf"],
      ["12459", "Berlin-Oberschöneweide"],
      ["10243", "Berlin-Friedrichshain"],
      ["13585", "Berlin-Spandau"],
      ["12305", "Berlin-Lichtenrade"],
    ];
    const list = [...only.map((z, i) => mk(`b${i}`, z, "Berlin")), ...districts.map(([z, t], i) => mk(`d${i}`, z, t))];
    expect(list).toHaveLength(74);
    const out = searchMarkets(list, { town: "Berlin Spandau" });
    expect(out.markets).toHaveLength(MAX_MARKETS_PER_CHAIN);
    expect(out.markets[0].town).toBe("Berlin-Spandau");
    // Every one of the first ten is in 135xx (8 markets there) or the nearest postcode region (13xxx).
    expect(out.markets.slice(0, 8).every((x) => x.zip?.startsWith("135"))).toBe(true);
    expect(out.markets.every((x) => x.zip?.startsWith("13"))).toBe(true);
    // No district of another place (Neukölln, Hellersdorf ...) is offered for Spandau.
    expect(out.markets.some((x) => x.town !== "Berlin" && x.town !== "Berlin-Spandau")).toBe(false);
    expect(out.ambiguous).toBe(true);
  });

  it("keeps the real Spandau distribution: one market says Berlin-Spandau, the others only Berlin (Penny list)", () => {
    const list = [
      mk("565756", "13585", "Berlin-Spandau"),
      mk("4030107", "13585", "Berlin"),
      mk("4030908", "13587", "Berlin"),
      mk("4030345", "13593", "Berlin"),
      mk("4030353", "13581", "Berlin"),
      mk("4030380", "13589", "Berlin"),
      mk("4030854", "13595", "Berlin"),
      mk("9", "10115", "Berlin"),
    ];
    const out = searchMarkets(list, { town: "Berlin Spandau" });
    expect(out.markets[0].id).toBe("565756");
    expect(out.markets.map((x) => x.id)).toHaveLength(8);
    expect(out.ambiguous).toBe(true);
    // With the postcode the nearest ones come first and nothing is asked.
    const near = searchMarkets(list, { zip: "13585", town: "Berlin Spandau" });
    expect(near.markets.slice(0, 2).map((x) => x.id)).toEqual(["565756", "4030107"]);
    expect(near.ambiguous).toBeUndefined();
  });
});
