// Review round 4 of PR 312 (#238): water beside "oder" independent of the inflection check; water the shopper wrote is bought.
import { describe, expect, it } from "vitest";
import { buyNames } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { searchTerm } from "../src/chains/globusRegular";
import { wantedOf } from "../src/fetchPlan";
import { shopItemsFromList } from "../src/shopPlanItems";

describe("water at oder/or whatever the other side is", () => {
  it("is dropped before the inflection check", () => {
    for (const [text, buy] of [
      ["Wasser oder heißer Fond", "heißer Fond"],
      ["Wasser oder trockener Weißwein", "trockener Weißwein"],
      ["Wasser oder heller Fond", "heller Fond"],
      ["Wasser oder naturtrüber Apfelsaft", "naturtrüber Apfelsaft"],
      ["Wasser oder heiße Brühe", "heiße Brühe"],
      ["water or hot chicken stock", "hot chicken stock"],
      ["heißes Wasser oder Brühe", "Brühe"],
      ["Fond oder heißes Wasser", "Fond"],
      ["hot water or chicken stock", "chicken stock"],
    ]) {
      expect(splitOr(text), text).toEqual([buy]);
      expect(buyNames(text), text).toEqual([buy]);
      expect(searchTerm(text), text).toBe(buy);
      expect(wantedOf(shopItemsFromList(`- [ ] 1 cup ${text} · A\n`))[0].name, text).toBe(buy);
    }
  });
});

describe("water the shopper wrote", () => {
  it("is a product: buyNames keeps the name without a recipe, drops it with one", () => {
    expect(buyNames("Leitungswasser")).toEqual([]);
    expect(buyNames("Leitungswasser", false)).toEqual(["Leitungswasser"]);
    expect(buyNames("Flaschen Wasser", false)).toEqual(["Flaschen Wasser"]);
  });
  it("gets a wanted item with a name", () => {
    const wanted = wantedOf(shopItemsFromList("- [ ] 6 Flaschen Wasser\n- [ ] Leitungswasser\n- [ ] 1 Kiste Wasser\n"));
    expect(wanted.map((w) => w.name)).toEqual(["Flaschen Wasser", "Leitungswasser", "Kiste Wasser"]);
    expect(wanted.every((w) => typeof w.name === "string" && w.name.length > 0)).toBe(true);
    expect(searchTerm("Leitungswasser")).toBe("Leitungswasser");
  });
});
