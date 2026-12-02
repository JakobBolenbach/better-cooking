// List names of recipe lines (issue #238, round "buy names"): a tail after a comma or in brackets that is no kind of the ingredient
// (where it comes from, an alternative, an example, a ratio) does not become part of the name. Rules in docs/shopping-identity.md.
import { describe, expect, it } from "vitest";
import { ingredientKey, sameIngredient } from "../src/ingredientKey";
import { alternativesOf } from "../src/ingredientTail";
import { addToList, itemFromLine, itemLine, merge, readItemLine } from "../src/shopping";
import { shopItemsFromList } from "../src/shopPlanItems";

const name = (line: string) => itemFromLine(line, "R").name;

describe("where an ingredient comes from is no kind", () => {
  it("cuts where a thing that is sold packaged anyway comes from", () => {
    expect(name("200 ml Geflügelfond, aus dem Glas")).toBe("Geflügelfond");
    expect(name("2 cups Stock, from a jar")).toBe("Stock");
    expect(name("1 EL Senf, aus dem Glas")).toBe("Senf");
  });
  it("keeps a container that makes another product: Tomaten in der Dose are not fresh Tomaten", () => {
    expect(sameIngredient("Tomaten (aus der Dose)", "Tomaten")).toBe(false);
    expect(sameIngredient("Kichererbsen (aus der Dose)", "Kichererbsen")).toBe(false);
    expect(sameIngredient("Gurken, im Glas", "Gurken")).toBe(false);
    expect(name("Kichererbsen (aus der Dose)")).toBe("Kichererbsen, aus der Dose");
  });
  it("keeps a tail that is a thing and no container: Sardinen in Tomatensauce, Saft einer Limette", () => {
    expect(sameIngredient("Sardinen, in einer Tomatensauce", "Sardinen")).toBe(false);
    expect(sameIngredient("Saft, von einer Limette", "Saft")).toBe(false);
  });
  it("does not add fresh and tinned goods up on the list", () => {
    const text = "- [ ] 400 g Tomaten, aus der Dose · A\n- [ ] 500 g Tomaten · B\n";
    expect(shopItemsFromList(text)).toHaveLength(2);
  });
  it("also reads a line that was written before (the container word is gone already)", () => {
    expect(sameIngredient("Geflügelfond, aus dem", "Geflügelfond")).toBe(true);
    expect(ingredientKey("Geflügelfond, aus dem")).toBe(ingredientKey("Geflügelfond"));
  });
  it("keeps a source that is a kind: vom Rind, aus Dinkel", () => {
    expect(sameIngredient("Hackfleisch, vom Rind", "Hackfleisch, vom Schwein")).toBe(false);
    expect(sameIngredient("Mehl, aus Dinkel", "Mehl")).toBe(false);
    expect(sameIngredient("Milch (mit 3,5 % Fett)", "Vollmilch")).toBe(true);
  });
});

describe("an alternative or an example is no kind", () => {
  it("leaves the alternative out of the name and keeps it in brackets on the line", () => {
    const line = "50 g schwarze Walnusskerne, ersatzweise normale Walnusskerne";
    expect(name(line)).toBe("schwarze Walnusskerne (ersatzweise normale Walnusskerne)");
    expect(ingredientKey(name(line))).toBe(ingredientKey("schwarze Walnusskerne"));
    expect(alternativesOf(line)).toEqual(["ersatzweise normale Walnusskerne"]);
  });
  it("survives writing the line to the list and reading it back", () => {
    const text = itemLine(itemFromLine("50 g schwarze Walnusskerne, ersatzweise normale Walnusskerne", "R"), "de");
    expect(text).toBe("- [ ] 50 g schwarze Walnusskerne (ersatzweise normale Walnusskerne) · R");
    expect(readItemLine(text)?.name).toBe("schwarze Walnusskerne (ersatzweise normale Walnusskerne)");
    expect(shopItemsFromList(text)[0]).toMatchObject({
      key: ingredientKey("schwarze Walnusskerne"),
      amount: 50,
      unit: "g",
    });
  });
  it("takes wahlweise and alternatively like ersatzweise", () => {
    expect(name("Reis, wahlweise Basmati")).toBe("Reis (wahlweise Basmati)");
    expect(name("1 cup Butter, alternatively Margarine")).toBe("Butter (alternatively Margarine)");
  });
  it("drops an example: z. B., zB, e.g., such as, statt", () => {
    expect(name("250 g Nudeln (z. B. Pappardelle)")).toBe("Nudeln");
    expect(name("250 g Nudeln, zB Penne")).toBe("Nudeln");
    expect(name("250 g Nudeln (z.B. Penne)")).toBe("Nudeln");
    expect(name("8 oz pasta (e.g. penne)")).toBe("pasta");
    expect(name("8 oz pasta, such as penne")).toBe("pasta");
    expect(name("100 g Butter, statt Margarine")).toBe("Butter");
    expect(alternativesOf("250 g Nudeln (z. B. Pappardelle)")).toEqual([]);
  });
  it("still drops a part with oder/or as before", () => {
    expect(name("1 Zwiebel, oder Schalotte")).toBe("Zwiebel");
  });
});

describe("pro, per and je are use words", () => {
  it("cuts a ratio note", () => {
    expect(name("Wasser, Wasser pro Nudeln")).toBe("Wasser, Wasser");
    expect(ingredientKey("Wasser, Wasser pro Nudeln")).toBe("wasser");
    expect(name("1 TL Salz pro Liter Wasser")).toBe("Salz");
    expect(name("1 Prise Salz per portion")).toBe("Salz");
  });
  it("keeps a size lead word working: (je 400 g)", () => {
    expect(name("2 Dosen Tomaten (je 400 g)")).toBe("Tomaten (400 g)");
  });
});

describe("lines written before this rule", () => {
  it("add up with the new line of the same ingredient: no amount is lost", () => {
    const old = "- [ ] 200 ml Geflügelfond, aus dem · A";
    const added = itemLine(itemFromLine("300 ml Geflügelfond, aus dem Glas", "B"), "de");
    // The plan reads both with today's key: one ingredient, 500 ml.
    expect(shopItemsFromList(`${old}\n${added}`)).toMatchObject([{ amount: 500, unit: "ml" }]);
    // On the list, merging a new line into the old text keeps both amounts as well.
    const merged = merge(readItemLine(old)!, itemFromLine("300 ml Geflügelfond, aus dem Glas", "B"));
    expect(merged).toMatchObject({ amount: 500, unit: "ml", name: "Geflügelfond, aus dem" });
  });
  it("keep their own key until they are read: nothing on the list is rewritten", () => {
    expect(readItemLine("- [ ] 200 ml Geflügelfond, aus dem · A")?.name).toBe("Geflügelfond, aus dem");
  });
});

describe("an alternative survives merging", () => {
  const withAlt = "50 g schwarze Walnusskerne, ersatzweise normale Walnusskerne";
  it("keeps it when a plainer line is added", () => {
    const merged = merge(itemFromLine(withAlt, "A"), itemFromLine("30 g schwarze Walnusskerne", "B"));
    expect(merged).toMatchObject({ amount: 80, unit: "g" });
    expect(alternativesOf(merged!.name)).toEqual(["ersatzweise normale Walnusskerne"]);
  });
  it("keeps it when the line on the list has none", () => {
    const merged = merge(readItemLine("- [ ] 30 g schwarze Walnusskerne · B")!, itemFromLine(withAlt, "A"));
    expect(merged).toMatchObject({ amount: 80, unit: "g" });
    expect(alternativesOf(merged!.name)).toEqual(["ersatzweise normale Walnusskerne"]);
  });
  it("keeps the alternatives of both lines once each", () => {
    const merged = merge(
      itemFromLine(withAlt, "A"),
      itemFromLine("20 g schwarze Walnusskerne, wahlweise Pekannüsse", "B"),
    );
    expect(alternativesOf(merged!.name).sort()).toEqual(["ersatzweise normale Walnusskerne", "wahlweise Pekannüsse"]);
    const again = merge(merged!, itemFromLine(withAlt, "C"));
    expect(alternativesOf(again!.name)).toHaveLength(2);
  });
  it("sorts the line into the store of the main name, not of the alternative", () => {
    const stores = [
      { name: "Nuss-Laden", words: ["Pekannüsse"] },
      { name: "Markt", words: ["Walnusskerne"] },
    ];
    const text = addToList("", [itemFromLine("50 g Haferflocken, ersatzweise Pekannüsse", "A")], "List", stores, "de");
    expect(text).not.toContain("## Nuss-Laden");
    const walnut = addToList("", [itemFromLine(withAlt, "A")], "List", stores, "de");
    expect(walnut).toContain("## Markt");
    expect(walnut).not.toContain("## Nuss-Laden");
  });
});
