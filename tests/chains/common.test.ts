import { describe, expect, it } from "vitest";
import {
  berlinDay,
  cleanText,
  isoDay,
  isNonFoodBlock,
  ldJsonBlocks,
  plausiblePrice,
  text,
  unitPriceText,
} from "../../src/chains/common";

describe("cleanText", () => {
  it("makes one plain line", () => {
    expect(cleanText("  a\n\tb\r\n c  ", 50)).toBe("a b c");
    expect(cleanText("x<b>y</b>z<script>q</script>", 50)).toBe("x y z q");
    expect(cleanText("a\u0000b​c‮d⁦e﻿", 50)).toBe("a b c d e");
  });
  it("cuts at the cap and rejects non-strings", () => {
    expect(cleanText("abcdefghij", 5)).toBe("abcde");
    expect(cleanText("ab  cd", 3)).toBe("ab");
    for (const v of [undefined, null, 5, {}, ["a"]]) expect(cleanText(v, 5)).toBe("");
  });
  it("keeps umlauts, emoji and the euro sign", () => {
    expect(cleanText("Käse 1 € 🧀", 50)).toBe("Käse 1 € 🧀");
  });
});

describe("plausiblePrice and isoDay", () => {
  it("accepts numbers above 0 up to 500, rounded to cents", () => {
    expect(plausiblePrice(1.994)).toBe(1.99);
    expect(plausiblePrice(500)).toBe(500);
    for (const v of [0, -1, 500.01, NaN, Infinity, "1.5", null, undefined]) expect(plausiblePrice(v)).toBeUndefined();
  });
  it("accepts real ISO days only", () => {
    expect(isoDay("2026-12-01")).toBe("2026-12-01");
    expect(isoDay("2028-02-29")).toBe("2028-02-29");
    for (const v of ["2026-02-31", "2026-13-01", "01.12.2026", "2026-12-1", "", 5, null])
      expect(isoDay(v)).toBeUndefined();
  });
  it("turns epoch seconds into the Berlin day", () => {
    expect(berlinDay(1796252400)).toBe("2026-12-03");
    expect(berlinDay(1796857199)).toBe("2026-12-09");
    expect(berlinDay("x")).toBeUndefined();
  });
  it("writes a unit price like the retailers do", () => {
    expect(unitPriceText(2.2, "kg")).toBe("2,20 EUR/kg");
  });
});

describe("embedded JSON", () => {
  it("lists the JSON-LD blocks that parse, in order", () => {
    const html =
      '<script type="application/ld+json">{"a":1}</script><script type="application/ld+json">{bad</script><script type="application/ld+json">[2]</script>';
    expect(ldJsonBlocks(html)).toEqual([{ a: 1 }, [2]]);
    expect(ldJsonBlocks("<script type='application/ld+json'>")).toEqual([]);
  });
});

describe("isNonFoodBlock", () => {
  it("knows non-food names of Penny and Aldi blocks, and no food", () => {
    for (const name of [
      "drogerie-und-haushalt1",
      "pflanzen-mo-sa",
      "Drogerie & Haushalt",
      "partyspass",
      "kinderwelt",
      "garten-und-baumarkt",
      "sport-und-freizeit",
      "kochen-und-backen",
      "Damenmode",
    ])
      expect(isNonFoodBlock(name)).toBe(true);
    for (const name of [
      "top-angebote",
      "obst-und-gemuese1",
      "kuehlregal",
      "framstag",
      "best-moments",
      "dauerhaft-im-preis-gesenkt",
      "food-highlights-fuer-alle",
      "sparen-auf-top-marken",
      "Süßigkeiten & Snacks",
      // food names that only share a word with a non-food block
      "Party-Snacks",
      "Geschenkideen",
      "Backen & Dekorieren",
      "Automatenkaffee",
    ])
      expect(isNonFoodBlock(name)).toBe(false);
  });

  it("sorts the real block titles of both Aldi Nord offer pages (02.12.2026), including Weihnachtsdeko and Kleine Geschenke", () => {
    const nonFood = [
      "Basteln",
      "Damenmode",
      "Feuerwerk",
      "Haushalt",
      "Herrenmode",
      "Kindermode",
      "Kosmetik",
      "Küche",
      "Pflanzen",
      "Schlafzimmer",
      "Spielzeug",
      "Weihnachtsdeko",
      "Wohnen",
      "Alltagshelfer",
      "Arbeitsmode",
      "Haustierbedarf",
      "Heimwerken",
      "KfZ-Pflege",
      "Kleine Geschenke",
      "Multimedia",
      "Wildtierfutter",
    ];
    const food = [
      "Aktion Mo. 30.11.",
      "Frische-Aktion: Fleisch, Fisch",
      "Frische-Aktion: Obst",
      "Gekühlte",
      "Getränke",
      "Gourmet-Aktion",
      "Haltbare Produkte",
      "Nikolaus-Aktion",
      "Snacks",
      "Wochen-Aktion",
      "Wochenend-Angebote",
      "XXL-Aktion",
    ];
    for (const name of nonFood) expect(isNonFoodBlock(name), name).toBe(true);
    for (const name of food) expect(isNonFoodBlock(name), name).toBe(false);
  });
});

describe("text", () => {
  it("decodes entities (the euro sign too) before it strips tags and invisible characters", () => {
    expect(text("5,49 &euro; <b>St&#x00fc;ck</b>​", 50)).toBe("5,49 € Stück");
    expect(text(5, 10)).toBe("");
  });
});
