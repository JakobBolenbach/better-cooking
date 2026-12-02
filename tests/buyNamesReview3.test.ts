// Review round 3 of PR 312 (#238): English "or", water beside an alternative, containers in brackets and on old lines, markers followed by a kind.
import { describe, expect, it } from "vitest";
import { buyNames, containerOf, onlyWater } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { searchTerm } from "../src/chains/globusRegular";
import { wantedOf } from "../src/fetchPlan";
import { ingredientKey, sameIngredient } from "../src/ingredientKey";
import { alternativesOf } from "../src/ingredientTail";
import type { PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { matchProducts } from "../src/productMatch";
import { itemFromLine } from "../src/shopping";
import { planInput, runPlan, shopItemsFromList } from "../src/shopPlanItems";

const TODAY = "2026-12-02";
const regular = (product: string, id: string, amount: string, price: number): RegularRow => ({
  product,
  id,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  page: "",
});
const titles = (item: string, list: string[]) =>
  matchProducts(
    item,
    list.map((title) => ({ title })),
  ).map((m) => m.product.title);

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";

/** The product each line of a list text is priced with at one store whose catalog holds `rows` (undefined: not priced). */
function priced(text: string, rows: RegularRow[]): (string | undefined)[] {
  const catalog: PriceCatalog = {
    header: {
      chain: "aldi-nord",
      fetched: "2026-12-01T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      sources: [],
      misses: [],
    },
    offers: [],
    regular: rows,
  };
  const input = planInput(text, STORES, {
    catalogs: { "aldi-nord": formatCatalog(catalog, "Aldi", "en") },
    today: TODAY,
  });
  const plan = runPlan(input, { mode: "atMost", today: TODAY });
  const by = new Map((plan.best?.stores ?? []).flatMap((s) => s.items.map((l) => [l.key, l.product] as const)));
  return input.items.map((i) => by.get(i.key));
}

describe("one word in front of a longer right side is no name of its own", () => {
  it("does not cut English adjectives", () => {
    for (const text of ["red or yellow bell pepper", "white or brown sugar", "fresh or frozen peas"]) {
      expect(splitOr(text)).toEqual([text]);
      expect(buyNames(text)).toHaveLength(1);
      expect(searchTerm(text)).not.toMatch(/^(?:red|white|fresh)$/u);
    }
  });
  it("still cuts a known noun and two nouns", () => {
    expect(splitOr("Honig oder brauner Zucker")).toEqual(["Honig", "brauner Zucker"]);
    expect(splitOr("butter or margarine")).toEqual(["butter", "margarine"]);
  });
});

describe("an English noun in front of a longer right side is a modifier", () => {
  it("does not cut chicken or vegetable stock, milk or dark chocolate, rice or white wine vinegar", () => {
    for (const text of [
      "chicken or vegetable stock",
      "milk or dark chocolate",
      "rice or white wine vinegar",
      "garlic or onion powder",
    ]) {
      expect(splitOr(text)).toEqual([text]);
      expect(buyNames(text)).toHaveLength(1);
      expect(searchTerm(text)).not.toMatch(/^(?:chicken|milk|rice|garlic)$/u);
    }
    expect(splitOr("Milk or dark chocolate")).toEqual(["Milk or dark chocolate"]);
  });
});

describe("water is never a buy name", () => {
  it("moves the alternative up", () => {
    expect(buyNames("Wasser oder Brühe")).toEqual(["Brühe"]);
    expect(buyNames("Gemüsebrühe oder Wasser")).toEqual(["Gemüsebrühe"]);
    expect(searchTerm("Wasser oder Brühe")).toBe("Brühe");
    expect(wantedOf(shopItemsFromList("- [ ] 200 ml Wasser oder Brühe · A\n"))[0].name).toBe("Brühe");
  });
  it("never prices the line with a mineral water", () => {
    const rows = [regular("Mineralwasser 1,5 l", "1", "1,5 l", 0.29), regular("Brühe", "2", "500 ml", 1.29)];
    expect(priced("- [ ] 200 ml Wasser oder Brühe · A\n", rows)[0]).toBe("Brühe");
  });
});

describe("water beside a longer alternative", () => {
  it("is dropped whichever side it is on", () => {
    for (const [text, buy] of [
      ["water or chicken broth", "chicken broth"],
      ["chicken broth or water", "chicken broth"],
      ["Wasser oder heiße Gemüsebrühe", "heiße Gemüsebrühe"],
      ["Wasser oder Gemüsebrühe", "Gemüsebrühe"],
    ]) {
      expect(splitOr(text)).toEqual([buy]);
      expect(buyNames(text)).toEqual([buy]);
      expect(searchTerm(text)).toBe(buy);
      expect(wantedOf(shopItemsFromList(`- [ ] 1 cup ${text} · A\n`))[0].name).toBe(buy);
    }
  });
});

describe("known English nouns in front of or", () => {
  it("cuts butter or olive oil and the like", () => {
    expect(splitOr("butter or olive oil")).toEqual(["butter", "olive oil"]);
    expect(splitOr("Honey or maple syrup")).toEqual(["Honey", "maple syrup"]);
    expect(splitOr("sugar or maple syrup")).toEqual(["sugar", "maple syrup"]);
    expect(buyNames("butter or olive oil")).toEqual(["butter", "olive oil"]);
  });
  it("keeps a modifier and a kind together", () => {
    expect(splitOr("milk or dark chocolate")).toHaveLength(1);
    expect(splitOr("rice or white wine vinegar")).toHaveLength(1);
    expect(splitOr("chicken or vegetable stock")).toHaveLength(1);
  });
});

describe("known German nouns whatever their ending", () => {
  it("cuts Zucker oder brauner Zucker", () => {
    expect(splitOr("Zucker oder brauner Zucker")).toEqual(["Zucker", "brauner Zucker"]);
    expect(splitOr("Pilze oder frische Kräuter")).toHaveLength(1);
  });
});

describe("a colour after an example colour", () => {
  it("stays an example", () => {
    expect(ingredientKey("Paprika, z. B. rot, gelb")).toBe(ingredientKey("Paprika"));
  });
});

describe("a container is guessed only for a line that was cut off", () => {
  it("reads no can into a pack the thing comes from", () => {
    const key = ingredientKey("Orangensaft, aus der Dose");
    for (const line of ["Orangensaft (aus der Packung)", "Joghurt (aus dem Becher)", "Hefe (aus dem Würfel)"]) {
      expect(containerOf(itemFromLine(line, "R").name)).toBeUndefined();
      expect(ingredientKey(line)).not.toContain("dose");
      expect(ingredientKey(line)).not.toContain("glas");
    }
    // A pack it comes from is no kind: the line is the plain thing, and no can.
    expect(sameIngredient("Orangensaft (aus der Packung)", "Orangensaft")).toBe(true);
    expect(sameIngredient("Orangensaft (aus der Packung)", "Orangensaft, aus der Dose")).toBe(false);
    expect(key).toContain("dose");
  });
  it("still reads the cut lines of an older version", () => {
    expect(containerOf("Tomaten, aus der")).toBe("Dose");
    expect(containerOf("Gurken, im")).toBe("Glas");
  });
});

describe("a cut line keeps its container through the whole plan", () => {
  const rows = [regular("Tomaten", "1", "500 g", 1.49), regular("Tomaten 400 g Dose", "2", "400 g", 0.89)];
  it("wants and prices tinned tomatoes for 'Tomaten, aus der'", () => {
    const wanted = wantedOf(shopItemsFromList("- [ ] 400 g Tomaten, aus der · A\n"));
    expect(wanted[0].container).toBe("Dose");
    expect(priced("- [ ] 400 g Tomaten, aus der · A\n", rows)[0]).toBe("Tomaten 400 g Dose");
  });
  it("prices a line written by hand with the container in brackets", () => {
    const text = "- [ ] 400 g Kichererbsen (aus der Dose) · A\n";
    const wanted = wantedOf(shopItemsFromList(text));
    expect(wanted[0]).toMatchObject({ name: "Kichererbsen", container: "Dose" });
    expect(priced(text, [regular("Kichererbsen", "3", "400 g", 0.69)])[0]).toBe("Kichererbsen");
  });
  it("gives items without any buy-name word a key of their own per container", () => {
    const a = wantedOf([{ ...shopItemsFromList("- [ ] 2 Bio (aus der Dose) · A\n")[0] }])[0];
    const b = wantedOf([{ ...shopItemsFromList("- [ ] 2 Bio · B\n")[0] }])[0];
    expect(a.key).toContain("(dose)");
    expect(a.key).not.toBe(b.key);
  });
});

describe("a part after a marker belongs to it only if it is no kind", () => {
  it("keeps a kind or product word after an example", () => {
    expect(sameIngredient("Tomaten, z. B. Cherry, getrocknet", "Tomaten")).toBe(false);
    expect(sameIngredient("Nudeln, z. B. Penne, Vollkorn", "Nudeln")).toBe(false);
    expect(sameIngredient("Nudeln, z. B. Penne, Fusilli", "Nudeln")).toBe(true);
  });
  it("leaves preparation after an alternative out of it", () => {
    expect(alternativesOf("Mehl, ersatzweise Dinkelmehl, gesiebt")).toEqual(["ersatzweise Dinkelmehl"]);
    expect(itemFromLine("Mehl, ersatzweise Dinkelmehl, gesiebt", "R").name).toBe("Mehl (ersatzweise Dinkelmehl)");
  });
  it("removes both markers of one bracket", () => {
    expect(alternativesOf("Mehl (ersatzweise Dinkelmehl; wahlweise Roggenmehl)")).toEqual([
      "ersatzweise Dinkelmehl",
      "wahlweise Roggenmehl",
    ]);
    expect(buyNames("Mehl (ersatzweise Dinkelmehl; wahlweise Roggenmehl)")).toEqual(["Mehl", "Dinkelmehl"]);
  });
});

describe("matches for title patterns of a Fristo catalog", () => {
  it("does not take the mixed drink Cola Mix for Cola", () => {
    expect(titles("Cola", ["Cola Mix", "Cola 1,5 l"])).toEqual(["Cola 1,5 l"]);
    expect(titles("Cola", ["Cola Mix"])).toEqual([]);
  });
  it("keeps Mix products of fresh and frozen goods: Paprika Mix is Paprika, Beeren Mix is Beeren", () => {
    expect(titles("Paprika", ["Paprika Mix 500 g"])).toEqual(["Paprika Mix 500 g"]);
    expect(titles("Beeren", ["Beeren Mix 300 g"])).toEqual(["Beeren Mix 300 g"]);
  });
});

describe("a bare adjective beside a water side", () => {
  it.each([
    "heißes oder warmes Wasser",
    "hot or cold water",
    "heißes oder Eiswasser",
    "boiling or cold water",
    "abgekochtes oder gefiltertes Wasser",
  ])("%s is water, no fragment", (line) => {
    expect(buyNames(line)).toEqual([]);
    expect(onlyWater(line)).toBe(true);
    expect(shopItemsFromList(`- [ ] 1 l ${line} · A\n`)).toEqual([]);
  });
  it("keeps a real name beside water", () => {
    expect(buyNames("Wasser oder heiße Brühe")).toEqual(["heiße Brühe"]);
    expect(buyNames("water or hot chicken stock")).toEqual(["hot chicken stock"]);
    expect(buyNames("Brühe oder heißes Wasser")).toEqual(["Brühe"]);
  });
});

describe("water inside a completed alternative", () => {
  it("is never left as a fragment", () => {
    expect(splitOr("kaltes oder lauwarmes Wasser")).toEqual(["kaltes Wasser", "lauwarmes Wasser"]);
    expect(buyNames("kaltes oder lauwarmes Wasser")).toEqual([]);
    // a list line that only offers water was written by the shopper (a recipe's never gets there): it keeps its own text
    expect(searchTerm("kaltes oder lauwarmes Wasser")).toBe("kaltes oder lauwarmes Wasser");
    expect(wantedOf(shopItemsFromList("- [ ] 1 l kaltes oder lauwarmes Wasser · A\n"))).toEqual([]);
    expect(buyNames("heißes oder kochendes Wasser")).toEqual([]);
    expect(buyNames("Sprudel- oder Leitungswasser")).toEqual(["Sprudelwasser"]);
    expect(buyNames("Mineral- oder Leitungswasser")).toEqual(["Mineralwasser"]);
    expect(searchTerm("Mineral- oder Leitungswasser")).toBe("Mineralwasser");
    expect(wantedOf(shopItemsFromList("- [ ] 1 l Mineral- oder Leitungswasser · A\n"))[0].name).toBe("Mineralwasser");
  });
});

describe("English or with a compound on the right", () => {
  it("keeps the left word as the modifier", () => {
    for (const text of [
      "flour or corn tortillas",
      "rice or cider vinegar",
      "rice or apple cider vinegar",
      "wine or sherry vinegar",
      "milk or semisweet chocolate",
      "lemon or lime juice",
    ]) {
      expect(splitOr(text)).toEqual([text]);
      expect(searchTerm(text)).toBe(text);
      expect(wantedOf(shopItemsFromList(`- [ ] 1 ${text} · A\n`))[0].name).toBe(text);
    }
  });
});
