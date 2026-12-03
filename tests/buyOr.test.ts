// "oder" in a buy name, container phrases, markers with punctuation, the longest key and the names of a merged line (#238, review of PR 312).
import { describe, expect, it } from "vitest";
import { buyNames, containerIn, withoutContainer } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { searchTerm } from "../src/chains/globusRegular";
import { capKey, wantedOf } from "../src/fetchPlan";
import { ingredientKey, sameIngredient } from "../src/ingredientKey";
import { alternativesOf } from "../src/ingredientTail";
import { matchProducts, prepareItem } from "../src/productMatch";
import { itemFromLine, merge } from "../src/shopping";
import { shopItemsFromList } from "../src/shopPlanItems";
import { isWater } from "../src/water";

const name = (line: string) => itemFromLine(line, "R").name;
const titles = (item: string, list: string[]) =>
  matchProducts(
    item,
    list.map((title) => ({ title })),
  ).map((m) => m.product.title);

describe("oder cuts only where both sides carry a noun", () => {
  it("gives adjectives the noun behind them", () => {
    expect(splitOr("rote oder gelbe Paprika")).toEqual(["rote Paprika", "gelbe Paprika"]);
    expect(splitOr("grüne oder schwarze Oliven")).toEqual(["grüne Oliven", "schwarze Oliven"]);
    expect(buyNames("rote oder gelbe Paprika")).toEqual(["rote Paprika", "gelbe Paprika"]);
  });
  it("gives a hyphen part the head of the compound behind it", () => {
    expect(splitOr("Weizen- oder Dinkelmehl")).toEqual(["Weizenmehl", "Dinkelmehl"]);
    expect(splitOr("Schweine- oder Rinderhack")).toEqual(["Schweinehack", "Rinderhack"]);
    expect(splitOr("Gemüse- oder Hühnerbrühe")).toEqual(["Gemüsebrühe", "Hühnerbrühe"]);
    expect(splitOr("Sonnenblumen- oder Rapsöl")).toEqual(["Sonnenblumenöl", "Rapsöl"]);
  });
  it("leaves out a hyphen part whose head it does not know, instead of searching for a fragment", () => {
    expect(splitOr("Wolkigen- oder Zauberding")).toEqual(["Zauberding"]);
    expect(buyNames("Schweine- oder Rinderhack").every((n) => !n.endsWith("-"))).toBe(true);
  });
  it("cuts two nouns", () => {
    expect(splitOr("Butter oder Margarine")).toEqual(["Butter", "Margarine"]);
    expect(splitOr("Olivenöl oder Rapsöl")).toEqual(["Olivenöl", "Rapsöl"]);
    expect(splitOr("Butter oder weiche Margarine")).toEqual(["Butter", "weiche Margarine"]);
  });
  it("keeps the first choice of an elided stem, whatever the length of the next word's front part", () => {
    expect(splitOr("Oliven- oder Sonnenblumenöl")).toEqual(["Olivenöl", "Sonnenblumenöl"]);
    expect(splitOr("Raps- oder Sonnenblumenöl")).toEqual(["Rapsöl", "Sonnenblumenöl"]);
    expect(splitOr("Apfel- oder Weißweinessig")).toEqual(["Apfelessig", "Weißweinessig"]);
    expect(splitOr("Rot- oder Weißweinessig")).toEqual(["Rotweinessig", "Weißweinessig"]);
    expect(splitOr("Weiß- oder Rotweinessig")).toEqual(["Weißweinessig", "Rotweinessig"]);
    expect(splitOr("Sonnenblumen- oder Traubenkernöl")).toEqual(["Sonnenblumenöl", "Traubenkernöl"]);
    expect(splitOr("Sonnenblumen- oder Kürbiskernöl")).toEqual(["Sonnenblumenöl", "Kürbiskernöl"]);
    expect(splitOr("Macadamia- oder Walnussöl")).toEqual(["Macadamiaöl", "Walnussöl"]);
    expect(splitOr("Sonnenblumen- oder Trauben- oder Kürbiskernöl")).toEqual([
      "Sonnenblumenöl",
      "Traubenkernöl",
      "Kürbiskernöl",
    ]);
    expect(splitOr("Erd- oder Walnussöl")).toEqual(["Erdnussöl", "Walnussöl"]);
    expect(splitOr("Hasel- oder Walnussöl")).toEqual(["Haselnussöl", "Walnussöl"]);
    expect(splitOr("Rot- oder Weißweinessig").join(" ")).not.toMatch(/Rotessig|Weißessig/);
    expect(splitOr("Rot- oder Weißkohl")).toEqual(["Rotkohl", "Weißkohl"]);
    expect(splitOr("Trauben- oder Apfelsaft")).toEqual(["Traubensaft", "Apfelsaft"]);
    expect(splitOr("Hasel- oder Mandelmehl").join(" ")).not.toContain("Haselmehl");
    expect(splitOr("Hasel- oder Mandelmilch").join(" ")).not.toContain("Haselmilch");
    expect(splitOr("Erd- oder Mandelbutter").join(" ")).not.toContain("Erdbutter");
    expect(splitOr("Wal- oder Pinienkerne").join(" ")).not.toContain("Walkerne");
    expect(splitOr("Trauben- oder Weizenmehl").join(" ")).not.toContain("Traubenmehl");
    expect(splitOr("Erd- oder Sesampaste").join(" ")).not.toContain("Erdpaste");
    expect(splitOr("Hasel- oder Kokosflocken").join(" ")).not.toContain("Haselflocken");
    expect(splitOr("Hasel- oder Mandelsirup").join(" ")).not.toContain("Haselsirup");
    expect(splitOr("Hasel- oder Mandelpulver").join(" ")).not.toContain("Haselpulver");
    expect(splitOr("Hasel- oder Walnüsse")).toEqual(["Haselnüsse", "Walnüsse"]);
    expect(splitOr("Erd- oder Walnussbutter")).toEqual(["Erdnussbutter", "Walnussbutter"]);
    expect(splitOr("Balsamico- oder Rotweinessig")).toEqual(["Balsamicoessig", "Rotweinessig"]);
  });
  it("never invents a compound from a long front that holds two components", () => {
    expect(splitOr("Rinder- oder Kalbsbratwurst")).not.toContain("Rinderwurst");
    expect(splitOr("Schweine- oder Rinderleberwurst")).not.toContain("Schweinewurst");
    expect(splitOr("Weizen- oder Dinkelvollkornmehl")).not.toContain("Weizenmehl");
    expect(splitOr("Weizen- oder Dinkelvollkornnudeln")).not.toContain("Weizennudeln");
  });
  it("never invents a compound where the cut is not certain", () => {
    expect(splitOr("Schweine- oder Rinderhackfleisch")).toEqual(["Schweinehackfleisch", "Rinderhackfleisch"]);
    expect(splitOr("Hähnchen- oder Putenbrustfilet")).toEqual(["Putenbrustfilet"]);
    expect(splitOr("Zimt- oder Rumstollen")).toEqual(["Zimtstollen", "Rumstollen"]);
  });
  it("does not cut where it cannot tell", () => {
    expect(splitOr("Pilze oder frische Kräuter")).toEqual(["Pilze oder frische Kräuter"]);
  });
  it("never reads one adjective of a pair as the whole name in the matcher", () => {
    expect(prepareItem("rote oder gelbe Paprika").words).toEqual(expect.arrayContaining(["paprika"]));
    expect(prepareItem("Schweine- oder Rinderhack").words).not.toContain("schwein-");
    const catalog = [
      "Rote Zwiebeln 1 kg",
      "Rote Bete 500 g",
      "Schweine Schnitzel",
      "Gelbe Paprika 500 g",
      "Rote Paprika 500 g",
    ];
    expect(titles("rote Paprika", catalog)).toEqual(["Rote Paprika 500 g"]);
    expect(titles("Schweinehack", ["Schweine Schnitzel", "Schweinehack 500 g"])).toEqual(["Schweinehack 500 g"]);
    expect(titles("rote oder gelbe Paprika", catalog)).toEqual(["Rote Paprika 500 g"]);
  });
  it("sends no fragment to a search", () => {
    expect(searchTerm("rote oder gelbe Paprika")).toBe("rote Paprika");
    expect(searchTerm("Schweine- oder Rinderhack")).toBe("Schweinehack");
  });
});

describe("a container phrase is a hint for the aisle, no words of the buy name", () => {
  it("is cut from the buy name and given as the container", () => {
    expect(buyNames("Kichererbsen, aus der Dose")).toEqual(["Kichererbsen"]);
    expect(buyNames("Gurken, im Glas")).toEqual(["Gurken"]);
    expect(containerIn("Kichererbsen aus der Dose")).toBe("Dose");
    expect(withoutContainer("Gurken im Glas")).toBe("Gurken");
    expect(withoutContainer("Tomaten aus der")).toBe("Tomaten");
  });
  it("matches tinned goods and keeps the item in the tinned aisle", () => {
    const item = prepareItem("Kichererbsen aus der Dose");
    expect(item.words).toEqual(["kichererb"]);
    expect(item.aisle).toBe("cans");
    expect(titles("Kichererbsen aus der Dose", ["Kichererbsen 400 g Dose", "Gurken im Glas"])).toEqual([
      "Kichererbsen 400 g Dose",
    ]);
    expect(searchTerm("Kichererbsen, aus der Dose")).toBe("Kichererbsen");
  });
  it("keeps tinned and loose goods two wanted items with their own keys", () => {
    const wanted = wantedOf(
      shopItemsFromList("- [ ] 400 g Kichererbsen, aus der Dose · A\n- [ ] 200 g Kichererbsen · B\n"),
    );
    expect(wanted).toHaveLength(2);
    expect(wanted[0].container).toBe("Dose");
    expect(wanted[0].name).toBe("Kichererbsen");
    expect(wanted[0].key).not.toBe(wanted[1].key);
  });
});

describe("a marker is meant with punctuation behind it, and holds for the comma parts that follow", () => {
  it("reads e.g., with a comma", () => {
    expect(name("200 g Pasta (e.g., Penne)")).toBe("Pasta");
    expect(ingredientKey("pasta (e.g., penne)")).toBe(ingredientKey("pasta"));
  });
  it("reads alternativ: and z. B.:", () => {
    expect(alternativesOf("Pinienkerne (alternativ: Sonnenblumenkerne)")).toEqual(["alternativ: Sonnenblumenkerne"]);
    expect(buyNames("Pinienkerne (alternativ: Sonnenblumenkerne)")).toEqual(["Pinienkerne", "Sonnenblumenkerne"]);
    expect(sameIngredient("Nudeln (z. B.: Penne)", "Nudeln")).toBe(true);
  });
  it("lets one example hold for the parts after it", () => {
    expect(name("Nudeln, z. B. Penne, Fusilli")).toBe("Nudeln");
    expect(buyNames("Nudeln, z. B. Penne, Fusilli")).toEqual(["Nudeln"]);
    expect(sameIngredient("Nudeln, z. B. Penne, Fusilli", "Nudeln")).toBe(true);
  });
  it("knows anstatt", () => {
    expect(sameIngredient("Butter (anstatt Margarine)", "Butter")).toBe(true);
  });
});

describe("an alternative marker without a comma", () => {
  it("buys the first name and offers the second, as with a comma", () => {
    for (const marker of ["ersatzweise", "alternativ", "wahlweise", "Wahlweise"]) {
      expect(buyNames(`Walnusskerne ${marker} Haselnusskerne`), marker).toEqual(["Walnusskerne", "Haselnusskerne"]);
      expect(sameIngredient(`Walnusskerne ${marker} Haselnusskerne`, "Walnusskerne"), marker).toBe(true);
    }
    expect(buyNames("Walnusskerne ersatzweise Haselnusskerne")).toEqual(
      buyNames("Walnusskerne, ersatzweise Haselnusskerne"),
    );
    expect(alternativesOf("Walnusskerne ersatzweise Haselnusskerne")).toEqual(["ersatzweise Haselnusskerne"]);
  });
  it("takes a joining word before the marker with it", () => {
    expect(buyNames("Butter oder alternativ Margarine")).toEqual(["Butter", "Margarine"]);
    expect(sameIngredient("Butter oder alternativ Margarine", "Butter")).toBe(true);
    expect(buyNames("Salz und wahlweise Pfeffer")).toEqual(["Salz", "Pfeffer"]);
    expect(buyNames("butter or alternatively margarine")).toEqual(["butter", "margarine"]);
  });
  it("keeps a line without a marker and a marker at the start of a bracket", () => {
    expect(buyNames("Walnusskerne")).toEqual(["Walnusskerne"]);
    expect(buyNames("Walnusskerne (wahlweise Pinienkerne)")).toEqual(["Walnusskerne", "Pinienkerne"]);
  });
});

describe("what a store is asked, and what is remembered", () => {
  it("has at most the main name and one alternative", () => {
    expect(buyNames("Butter oder Margarine (ersatzweise Öl)")).toEqual(["Butter", "Margarine"]);
    const [w] = wantedOf(shopItemsFromList("- [ ] 100 g Butter oder Margarine (ersatzweise Öl) · A\n"));
    expect([w.name, ...(w.alt ?? [])]).toHaveLength(2);
  });
  it("keeps a key within the length of a remembered miss and tells long keys apart", () => {
    const long = "schwarz walnussker | normal walnussker mit viel zusatz und einem sehr langen zweiten namen";
    expect(capKey(long).length).toBeLessThanOrEqual(60);
    expect(capKey(long + "x")).not.toBe(capKey(long));
    expect(capKey("milch")).toBe("milch");
    const [w] = wantedOf(
      shopItemsFromList(
        `- [ ] 100 g schwarze Walnusskerne (ersatzweise helle Haselnusskerne aus kontrolliertem Anbau mit Schale) · A\n`,
      ),
    );
    expect(w.key.length).toBeLessThanOrEqual(60);
  });
});

describe("je", () => {
  it("cuts a use but keeps the kinds of a spread", () => {
    expect(sameIngredient("Salz je 100 g", "Salz")).toBe(true);
    expect(sameIngredient("2 Paprikaschoten (je 1 rote und 1 gelbe)", "Paprikaschoten")).toBe(false);
    expect(ingredientKey("Paprikaschoten (je 1 rote und 1 gelbe)")).toBe(ingredientKey("Paprikaschoten (rote, gelbe)"));
  });
});

describe("packaged goods are found by the end of the noun", () => {
  it("cuts where a broth or sauce comes from", () => {
    expect(name("500 ml Gemüsebrühe, aus dem Glas")).toBe("Gemüsebrühe");
    expect(name("1 Glas Bratensoße, aus dem Glas")).toBe("Bratensoße");
    expect(sameIngredient("Hühnerbrühe, aus dem Glas", "Hühnerbrühe")).toBe(true);
  });
  it("does not read a part of a word: Stockfisch, Fondant, Senfkörner", () => {
    expect(sameIngredient("Stockfisch, aus der Dose", "Stockfisch")).toBe(false);
    expect(sameIngredient("Fondant, im Glas", "Fondant")).toBe(false);
    expect(sameIngredient("Senfkörner, aus dem Glas", "Senfkörner")).toBe(false);
  });
});

describe("a line written before the container word was kept", () => {
  it("is the same ingredient as the line now", () => {
    expect(sameIngredient("Tomaten, aus der", "Tomaten, aus der Dose")).toBe(true);
    expect(sameIngredient("Gurken, im", "Gurken, im Glas")).toBe(true);
    expect(sameIngredient("Tomaten, aus der", "Tomaten")).toBe(false);
  });
});

describe("temperature is no kind of water", () => {
  it("is water with a temperature", () => {
    expect(isWater("lauwarmes Wasser (ca. 37 °C)")).toBe(true);
    expect(isWater("Wasser (35 Grad)")).toBe(true);
    expect(isWater("Wasser, 40 °")).toBe(true);
    expect(isWater("warm water (110 degrees F)")).toBe(true);
    expect(shopItemsFromList("- [ ] 300 ml lauwarmes Wasser (ca. 37 °C) · A\n")).toEqual([]);
  });
});

describe("the name of a merged line", () => {
  it("puts the alternative in front of the size of a can", () => {
    const a = itemFromLine("2 Dosen Tomaten (400 g)", "A");
    const b = itemFromLine("1 Dose Tomaten (400 g), ersatzweise passierte Tomaten", "B");
    const m = merge(a, b);
    expect(m?.name).toBe("Tomaten (ersatzweise passierte Tomaten) (400 g)");
  });
});
