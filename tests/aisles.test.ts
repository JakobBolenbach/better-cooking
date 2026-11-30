import { describe, expect, it } from "vitest";
import { AISLES, FORM_CONFLICTS, KEYWORD_COUNT, aisleOf, groupByAisle } from "../src/aisles";
import { shoppingView } from "../src/shoppingEdit";
import { CASES } from "./aisleCases";

describe("aisleOf", () => {
  for (const [aisle, names] of Object.entries(CASES))
    it(`puts ${aisle} where it belongs (${names.length} names)`, () => {
      const wrong = names.filter((n) => aisleOf(n) !== aisle).map((n) => `${n} → ${aisleOf(n)}`);
      expect(wrong).toEqual([]);
    });

  it("covers more than 250 names and has more than 800 entries in the lists", () => {
    expect(Object.values(CASES).flat().length).toBeGreaterThan(250);
    expect(KEYWORD_COUNT).toBeGreaterThan(800);
    expect(KEYWORD_COUNT).toBeLessThan(1100);
  });

  it("lets the last part of a German compound decide", () => {
    expect(aisleOf("Tomaten")).toBe("produce");
    expect(aisleOf("Kirschtomaten")).toBe("produce");
    expect(aisleOf("Tomatenmark")).toBe("cans");
    expect(aisleOf("Dosentomaten")).toBe("cans");
    expect(aisleOf("Schlagsahne")).toBe("dairy");
    expect(aisleOf("Erdnussbutter")).toBe("cans");
    expect(aisleOf("Butterkeks")).toBe("sweets");
    expect(aisleOf("Buttermilch")).toBe("dairy");
    expect(aisleOf("Schweinefleisch")).toBe("meat");
    expect(aisleOf("Wildschwein")).toBe("meat");
  });

  it("lets the last word of an English name decide", () => {
    expect(aisleOf("olive oil")).toBe("spices");
    expect(aisleOf("garlic powder")).toBe("spices");
    expect(aisleOf("chicken stock")).toBe("cans");
    expect(aisleOf("chicken breast")).toBe("meat");
    expect(aisleOf("coconut oil")).toBe("spices");
    expect(aisleOf("lemon juice")).toBe("spices");
    expect(aisleOf("orange juice")).toBe("drinks");
  });

  it("ignores amounts words, case, umlaut spelling and hyphens", () => {
    expect(aisleOf("KÄSE")).toBe("dairy");
    expect(aisleOf("kaese")).toBe("dairy");
    expect(aisleOf("Hähnchenbrust")).toBe("meat");
    expect(aisleOf("Haehnchenbrust")).toBe("meat");
    expect(aisleOf("Dinkel-Vollkornmehl")).toBe("dry");
    expect(aisleOf("Bio-Eier")).toBe("dairy");
    expect(aisleOf("Mozzarella-Kugeln")).toBe("dairy");
  });

  it("does not match the end of an unrelated word", () => {
    expect(aisleOf("Preiselbeeren")).toBe("produce");
    expect(aisleOf("Reise")).not.toBe("frozen");
    expect(aisleOf("Zweig")).toBe("other");
    expect(aisleOf("Hanteln")).toBe("other");
    expect(aisleOf("Brei")).toBe("other");
    expect(aisleOf("Rente")).toBe("other");
    expect(aisleOf("Ente")).toBe("meat");
  });

  it("prefers a word before a comma to the words after it", () => {
    expect(aisleOf("Butter, weich")).toBe("dairy");
    expect(aisleOf("Mehl, Type 405")).toBe("dry");
    expect(aisleOf("Joghurt, 3,5 % Fett")).toBe("dairy");
    expect(aisleOf("Zwiebel, rot")).toBe("produce");
  });

  it("lets frozen and tinned override the shelf of the thing", () => {
    expect(aisleOf("Spinat")).toBe("produce");
    expect(aisleOf("TK Spinat")).toBe("frozen");
    expect(aisleOf("Wasser (Glas)")).toBe("drinks");
    expect(aisleOf("Mais (Dose)")).toBe("cans");
    expect(aisleOf("Pilze, Dose")).toBe("cans");
  });

  it("is the same for the same name every time and never throws", () => {
    for (const n of ["", "!!!", "€€", "Äpfel", "ñandú", "x".repeat(500)]) expect(aisleOf(n)).toBe(aisleOf(n));
  });
});

describe("groupByAisle", () => {
  const rows = ["Milch", "Tomaten", "Zeitschrift", "Brot", "Butter", "Äpfel", "Spülmittel", "TK-Erbsen", "Mehl"].map(
    (name, n) => ({
      name,
      n,
    }),
  );

  it("sorts the groups by the walk through the store and leaves out empty ones", () => {
    const groups = groupByAisle(rows);
    expect(groups.map((g) => g.aisle)).toEqual(["produce", "bakery", "dairy", "dry", "frozen", "household", "other"]);
    expect(groups.map((g) => g.aisle)).toEqual(AISLES.filter((a) => groups.some((g) => g.aisle === a)));
  });

  it("keeps the row objects and their order inside a group", () => {
    const groups = groupByAisle(rows);
    const dairy = groups.find((g) => g.aisle === "dairy")!;
    expect(dairy.rows.map((r) => r.name)).toEqual(["Milch", "Butter"]);
    expect(dairy.rows[0]).toBe(rows[0]);
    expect(dairy.rows[1]).toBe(rows[4]);
    expect(groups.flatMap((g) => g.rows).sort((a, b) => a.n - b.n)).toEqual(rows);
  });

  it("returns no groups for no rows and does not change its input", () => {
    expect(groupByAisle([])).toEqual([]);
    const copy = [...rows];
    groupByAisle(rows);
    expect(rows).toEqual(copy);
  });
});

describe("lines of a real list", () => {
  // The list puts "1 Dose" and "1 Würfel" into the amount: the category is worked out from the row, name and unit.
  const shelf = (line: string) => groupByAisle(shoppingView(`- [ ] ${line}\n`).groups[0].rows)[0].aisle;

  it("knows a tin or jar by its unit", () => {
    for (const l of [
      "1 Dose Tomaten",
      "1 Dose Pfirsiche",
      "1 Glas Rote Bete",
      "1 Dose Erbsen",
      "2 cans tomatoes",
      "1 can corn",
      "2 Dosen Mais",
    ])
      expect(shelf(l), l).toBe("cans");
  });

  it("does not make a drink a tin", () => {
    expect(shelf("1 Glas Wasser")).toBe("drinks");
  });

  it("knows a cube of yeast as fresh yeast and the same yeast in a packet as dry", () => {
    expect(shelf("1 Würfel Hefe")).toBe("dairy");
    expect(shelf("1 Päckchen Trockenhefe")).toBe("dry");
    expect(shelf("1 Päckchen Hefe")).toBe("dry");
  });

  it("takes a herb or spice in spoons for the dried one", () => {
    expect(shelf("1 TL Paprika")).toBe("spices");
    expect(shelf("1 tsp paprika")).toBe("spices");
    expect(shelf("1 Prise Ingwer")).toBe("spices");
    expect(shelf("1 Paprika")).toBe("produce");
    expect(shelf("2 Paprika")).toBe("produce");
  });

  it("keeps ordinary lines where they were", () => {
    expect(shelf("500 g Mehl")).toBe("dry");
    expect(shelf("1 l Milch")).toBe("dairy");
    expect(shelf("2 Zwiebeln")).toBe("produce");
  });
});

describe("tin and frozen words", () => {
  it("lets a tin win over frozen but real frozen words win over a tin", () => {
    expect(aisleOf("Erbsen (Dose)")).toBe("cans");
    expect(aisleOf("canned peas")).toBe("cans");
    expect(aisleOf("Dosenerbsen")).toBe("cans");
    expect(aisleOf("Dosenpfirsiche")).toBe("cans");
    expect(aisleOf("Dosenmilch")).toBe("cans");
    expect(aisleOf("TK-Erbsen (Dose)")).toBe("frozen");
    expect(aisleOf("Tiefkühlbeutel")).toBe("household");
  });
});

describe("the name ends at a preposition", () => {
  it("reads only the ingredient", () => {
    expect(aisleOf("Thunfisch in Öl")).toBe("cans");
    expect(aisleOf("tuna in water")).toBe("cans");
    expect(aisleOf("Frischkäse mit Kräutern")).toBe("dairy");
    expect(aisleOf("Joghurt mit Früchten")).toBe("dairy");
    expect(aisleOf("Öl zum Anbraten")).toBe("spices");
    expect(aisleOf("Tomaten aus der Dose")).toBe("cans");
    expect(aisleOf("Brot zum Dippen")).toBe("bakery");
  });
});

describe("single words that used to go wrong", () => {
  it("has them on the right shelf", () => {
    const want: Record<string, string> = {
      Grillkohle: "household",
      Holzkohle: "household",
      Glühbirne: "household",
      Tiefkühlbeutel: "household",
      Kartoffelsalat: "dairy",
      Nudelsalat: "dairy",
      Hülsenfrüchte: "dry",
      Fruchtfleisch: "produce",
      Bratensaft: "cans",
      "rose water": "dry",
      Milchpulver: "dry",
      "milk powder": "dry",
      Erdbeeren: "produce",
      "Erdbeer-Joghurt": "dairy",
      Blaubeeren: "produce",
      Preiselbeeren: "produce",
      Schweineohren: "bakery",
      beer: "drinks",
      Bier: "drinks",
      Gnocchi: "dairy",
      Tortellini: "dairy",
      Ravioli: "dairy",
      Spätzle: "dairy",
      Peperoni: "produce",
      Jalapeños: "cans",
      kale: "produce",
      corn: "cans",
      Zuckererbsen: "produce",
      "Crème double": "dairy",
      "ground ginger": "spices",
      "gemahlener Ingwer": "spices",
      Kondensmilch: "cans",
      "evaporated milk": "cans",
      Haferdrink: "dairy",
      Kokosdrink: "dairy",
      "almond butter": "cans",
      "peanut butter": "cans",
      Erdnussmus: "cans",
      Mandelmus: "cans",
    };
    const wrong = Object.entries(want)
      .filter(([n, a]) => aisleOf(n) !== a)
      .map(([n]) => `${n} → ${aisleOf(n)}`);
    expect(wrong).toEqual([]);
  });
});

describe("game, cuts and a few spices", () => {
  it("puts them on the right shelf", () => {
    const want: Record<string, string> = {
      "Wildschweinrücken, ausgelöst": "meat",
      Wild: "meat",
      Wildschwein: "meat",
      Reh: "meat",
      Hirsch: "meat",
      Rehrücken: "meat",
      Rehkeule: "meat",
      Rinderfilet: "meat",
      Schweinefilet: "meat",
      Lammkeule: "meat",
      Schweineschulter: "meat",
      Lachsrücken: "meat",
      Lachsfilet: "meat",
      Hirschkeule: "meat",
      Pimentkörner: "spices",
      Piment: "spices",
      Pfefferkörner: "spices",
      Senfkörner: "spices",
      Paprikamark: "cans",
      Ajvar: "cans",
      "cream of tartar": "dry",
      Weinstein: "dry",
      Weinsteinbackpulver: "dry",
      "Sahne zum Kochen": "dairy",
      "cream cheese": "dairy",
    };
    const wrong = Object.entries(want)
      .filter(([n, a]) => aisleOf(n) !== a)
      .map(([n]) => `${n} → ${aisleOf(n)}`);
    expect(wrong).toEqual([]);
  });
});

describe("the word lists", () => {
  it("never make one form two shelves, whatever the order of the lists", () => {
    expect(FORM_CONFLICTS).toEqual([]);
  });
});
