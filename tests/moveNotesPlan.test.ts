// The plan of the move command (ADR 0015): targets, collisions, the pair, and the keys that follow a moved folder. Pure, self-written paths.
import { describe, expect, it } from "vitest";
import { hasPair, inTree, planMove, rebaseKeys, receiptTarget, targetOf, type MoveInput } from "../src/moveNotesPlan";

const input = (from: MoveInput["from"], taken: MoveInput["taken"] = () => null): MoveInput => ({
  lang: "de",
  from,
  taken,
  linksTo: (p) => (p === "Recipes" ? 3 : 1),
});

describe("targetOf", () => {
  it("puts the notes into the tree under their names, the cards note into Privat, the recipes into Recipes", () => {
    expect(targetOf("shoppingList", "Küche/Liste.md", "de")).toBe("Better Cooking/Liste.md");
    expect(targetOf("storesNote", "Läden.md", "en")).toBe("Better Cooking/Läden.md");
    expect(targetOf("cardsNote", "Kundenkarten.md", "de")).toBe("Better Cooking/Privat/Kundenkarten.md");
    expect(targetOf("cardsNote", "Loyalty cards.md", "en")).toBe("Better Cooking/Private/Loyalty cards.md");
    expect(targetOf("prices", "Preise", "de")).toBe("Better Cooking/Preise");
    expect(targetOf("recipes", "Rezepte", "de")).toBe("Better Cooking/Recipes");
  });
});

describe("planMove", () => {
  const all = {
    shoppingList: "Einkaufsliste.md",
    mealPlan: "Wochenplan.md",
    storesNote: "Läden.md",
    cardsNote: "Kundenkarten.md",
    prices: "Preise",
    recipes: "Recipes",
  };

  it("lists every move in order with its links, the pair in order", () => {
    const items = planMove(input(all));
    expect(items.map((m) => [m.kind, m.from, m.to, m.links])).toEqual([
      ["shoppingList", "Einkaufsliste.md", "Better Cooking/Einkaufsliste.md", 1],
      ["mealPlan", "Wochenplan.md", "Better Cooking/Wochenplan.md", 1],
      ["storesNote", "Läden.md", "Better Cooking/Läden.md", 1],
      ["cardsNote", "Kundenkarten.md", "Better Cooking/Privat/Kundenkarten.md", 1],
      ["prices", "Preise", "Better Cooking/Preise", 1],
      ["recipes", "Recipes", "Better Cooking/Recipes", 3],
    ]);
    expect(items.map((m) => m.folder)).toEqual([false, false, false, false, true, true]);
    expect(items.every((m) => !m.collision)).toBe(true);
  });

  it("leaves out what is not there and what already lies in the tree", () => {
    expect(
      planMove(input({ shoppingList: "Better Cooking/Einkaufsliste.md", mealPlan: "Wochenplan.md" })).map(
        (m) => m.kind,
      ),
    ).toEqual(["mealPlan"]);
    expect(planMove(input({}))).toEqual([]);
    expect(inTree("better cooking/x.md")).toBe(true);
    expect(inTree("Better Cooking")).toBe(false);
  });

  it("recipes at the top and in the tree: the command does not merge them, the recipe move is blocked", () => {
    const taken = (p: string) => (p === "Better Cooking/Recipes" ? "exact" : null);
    const items = planMove(input({ recipes: "Recipes" }, taken));
    expect(items.map((m) => [m.kind, m.collision])).toEqual([["recipes", "exists"]]);
  });

  it("a target that exists, or that differs only in case, blocks that move and is never overwritten", () => {
    const taken = (p: string) =>
      p === "Better Cooking/Wochenplan.md" ? "exact" : p === "Better Cooking/Einkaufsliste.md" ? "case" : null;
    const items = planMove(input(all, taken));
    expect(items.find((m) => m.kind === "mealPlan")?.collision).toBe("exists");
    expect(items.find((m) => m.kind === "shoppingList")?.collision).toBe("case");
    expect(items.find((m) => m.kind === "recipes")?.collision).toBeUndefined();
  });

  it("two moves with the same target block each other", () => {
    const items = planMove(input({ shoppingList: "A/Liste.md", mealPlan: "B/liste.md" }));
    expect(items.map((m) => m.collision)).toEqual(["twice", "twice"]);
  });

  it("the Stores note and the prices folder are blocked together: one blocked, both stay", () => {
    const items = planMove(input(all, (p) => (p === "Better Cooking/Preise" ? "exact" : null)));
    expect(items.find((m) => m.kind === "prices")?.collision).toBe("exists");
    expect(items.find((m) => m.kind === "storesNote")?.collision).toBe("pair");
    expect(hasPair(items)).toBe(false);
    expect(hasPair(planMove(input(all)))).toBe(true);
    expect(hasPair(planMove(input({ storesNote: "Läden.md" })))).toBe(false);
  });
});

describe("rebaseKeys", () => {
  it("moves the keys under a folder or equal to a note and leaves the values and other keys", () => {
    const rec = { "Recipes/A.md": 1, "recipes/B.md": 2, "Other/C.md": 3, Recipes: 4 };
    expect(rebaseKeys(rec, "Recipes", "Better Cooking/Recipes")).toEqual({
      "Better Cooking/Recipes/A.md": 1,
      "Better Cooking/Recipes/B.md": 2,
      "Other/C.md": 3,
      "Better Cooking/Recipes": 4,
    });
    expect(rebaseKeys({ "Liste.md": 1 }, "Liste.md", "Better Cooking/Liste.md")).toEqual({
      "Better Cooking/Liste.md": 1,
    });
  });
});

describe("receiptTarget", () => {
  it("keeps the year folder and the name, never a doubled folder", () => {
    const t = "Better Cooking/Privat/Kassenbons";
    expect(receiptTarget("Privat/Kassenbons/2026/x.md", t)).toBe(`${t}/2026/x.md`);
    expect(receiptTarget("Mein/Ordner/2025/x.md", t)).toBe(`${t}/2025/x.md`);
    expect(receiptTarget("Mein/Ordner/x.md", t)).toBe(`${t}/x.md`);
  });
});
