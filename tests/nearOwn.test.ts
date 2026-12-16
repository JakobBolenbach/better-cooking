// REWE and EDEKA under "Chains to search" (#645, #661): which chains start ticked, the note above the search, and what is kept on the device.
import { describe, expect, it } from "vitest";
import { isMarketSearch, searchNote, startTicked, storedOwn, withOwn } from "../src/nearOwn";
import { RADIUS_CHAINS } from "../src/chains";
import { trIn } from "../src/i18n";

const ALL = RADIUS_CHAINS.map((c) => c.id);
const WITHOUT = ALL.filter((id) => id !== "rewe" && id !== "edeka");

describe("which chains start ticked", () => {
  it("REWE and EDEKA start unticked on a device that never ticked them", () => {
    expect(startTicked({})).toEqual(WITHOUT);
  });
  it("only a chain this device left ticked starts ticked; an untick stays", () => {
    expect(startTicked({ rewe: true })).toEqual([...WITHOUT, "rewe"]);
    expect(startTicked({ edeka: true, rewe: false })).toEqual([...WITHOUT, "edeka"]);
    expect(startTicked({ edeka: true, rewe: true })).toEqual(ALL);
    expect(startTicked({ edeka: false, rewe: false })).toEqual(WITHOUT);
  });
});

describe("the note above the search", () => {
  const text = (ticked: Parameters<typeof searchNote>[0], lang: "en" | "de") =>
    searchNote(ticked).map((k) => trIn(lang, k, {}));
  it("is empty while neither REWE nor EDEKA is ticked", () => {
    expect(searchNote([])).toEqual([]);
    expect(searchNote(WITHOUT)).toEqual([]);
  });
  it("has the search, the price fetch and the risk for each case: REWE, EDEKA, both", () => {
    expect(searchNote(["rewe"])).toEqual(["nearNoteSentRewe", "nearNoteFetchRewe", "nearNoteRiskRewe"]);
    expect(searchNote(["edeka"])).toEqual(["nearNoteSentEdeka", "nearNoteFetchEdeka", "nearNoteRiskEdeka"]);
    expect(searchNote(["edeka", "rewe", "penny"])).toEqual([
      "nearNoteSentBoth",
      "nearNoteFetchBoth",
      "nearNoteRiskBoth",
    ]);
  });
  it("says for REWE what the search and the price fetch send to www.rewe.de, and that REWE has not agreed", () => {
    const [sent, fetch, risk] = text(["rewe"], "en");
    expect(sent).toMatch(/postcode.*IP address.*www\.rewe\.de.*one request per search/);
    expect(fetch).toMatch(/price fetch.*automatic one too.*market number.*name of every item.*www\.rewe\.de/);
    expect(risk).toMatch(/not agreed.*own risk/);
    const [sentDe, fetchDe, riskDe] = text(["rewe"], "de");
    expect(sentDe).toMatch(/PLZ.*IP-Adresse.*www\.rewe\.de/);
    expect(fetchDe).toMatch(/Preisabruf.*automatische.*Nummer des Marktes.*Namen jedes Artikels.*www\.rewe\.de/);
    expect(riskDe).toMatch(/nicht zugestimmt.*eigenes Risiko/);
  });
  it("says for EDEKA what the search sends and what the price fetch reads from www.edeka.de, and that its terms forbid it", () => {
    const [sent, fetch, risk] = text(["edeka"], "en");
    expect(sent).toMatch(/postcode \(else your town\).*IP address.*www\.edeka\.de.*one request per search/);
    expect(fetch).toMatch(/price fetch.*automatic one too.*offer page of the market.*www\.edeka\.de/);
    expect(risk).toMatch(/terms of use forbid automated reading and storing.*own risk/);
    const [sentDe, fetchDe, riskDe] = text(["edeka"], "de");
    expect(sentDe).toMatch(/PLZ \(sonst deinen Ort\).*www\.edeka\.de/);
    expect(fetchDe).toMatch(/Preisabruf.*automatische.*Angebotsseite.*www\.edeka\.de/);
    expect(riskDe).toMatch(/verbieten das automatische Lesen und Speichern.*eigenes Risiko/);
  });
  it("combines the common parts when both are ticked and still names both hosts, both fetches and both risks", () => {
    const [sent, fetch, risk] = text(["rewe", "edeka"], "en");
    expect(sent).toMatch(/www\.rewe\.de and www\.edeka\.de.*one request per chain and search/);
    expect(fetch).toMatch(/for REWE.*market number.*www\.rewe\.de.*for EDEKA.*offer page.*www\.edeka\.de/);
    expect(risk).toMatch(/REWE has not agreed.*EDEKA's terms.*own risk/);
  });
  it("is short, one sentence for the search and the fetch each, and has no dash in both languages", () => {
    for (const ticked of [["rewe"], ["edeka"], ["rewe", "edeka"]] as const)
      for (const lang of ["de", "en"] as const) {
        const parts = text(ticked, lang);
        expect(parts).toHaveLength(3);
        for (const t of parts) expect(t).not.toMatch(/[\u2013\u2014]/);
        expect(parts[0]?.split(/\.\s/)).toHaveLength(1);
        expect(parts[1]?.split(/\.\s/)).toHaveLength(1);
      }
  });
});

describe("what is kept on the device", () => {
  it("reads only booleans of REWE and EDEKA, from own properties; anything else is an empty state", () => {
    expect(storedOwn({ rewe: true, edeka: false })).toEqual({ rewe: true, edeka: false });
    expect(storedOwn({ rewe: "yes", penny: true, edeka: 1 })).toEqual({});
    expect(storedOwn(Object.create({ rewe: true }))).toEqual({});
    for (const bad of [undefined, null, "rewe", 3, ["rewe"], true]) expect(storedOwn(bad)).toEqual({});
  });
  it("sets one chain, and only REWE or EDEKA", () => {
    expect(withOwn({}, "rewe", true)).toEqual({ rewe: true });
    expect(withOwn({ rewe: true }, "rewe", false)).toEqual({ rewe: false });
    expect(withOwn({ rewe: true }, "edeka", true)).toEqual({ edeka: true, rewe: true });
    expect(withOwn({ rewe: true }, "penny", true)).toEqual({ rewe: true });
    expect([isMarketSearch("rewe"), isMarketSearch("edeka"), isMarketSearch("lidl")]).toEqual([true, true, false]);
  });
});
