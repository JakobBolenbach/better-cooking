// The decision of ADR 0015 point 3 and its places: pure functions of src/layout.ts. Self-written names.
import { describe, expect, it } from "vitest";
import {
  affectsLayout,
  automaticRecipeFolder,
  decideLayout,
  oldEvidence,
  recipeFolderOf,
  type EvidenceInput,
} from "../src/layout";

const base = (o: Partial<EvidenceInput> = {}): EvidenceInput => ({
  folderAuto: true,
  keyAtDefault: { shoppingList: true, mealPlan: true, storesNote: true, cardsNote: true },
  topNotes: [],
  recipesHaveNote: false,
  pricesHaveNote: false,
  entriesOf: () => 1,
  receiptsMarked: false,
  ...o,
});

describe("decideLayout: the two rules", () => {
  it("old evidence gives old, whatever else holds", () => {
    expect(decideLayout({ treeExists: true, newInstall: true, oldEvidence: true })).toBe("old");
  });
  it("without evidence the tree wins if Better Cooking exists or the device is a new install, else old", () => {
    expect(decideLayout({ treeExists: true, newInstall: false, oldEvidence: false })).toBe("tree");
    expect(decideLayout({ treeExists: false, newInstall: true, oldEvidence: false })).toBe("tree");
    expect(decideLayout({ treeExists: false, newInstall: false, oldEvidence: false })).toBe("old");
  });
});

describe("oldEvidence: the four candidate places", () => {
  it("(a) any note in the top-level Recipes while the recipe folder is automatic, and not otherwise", () => {
    expect(oldEvidence(base({ recipesHaveNote: true }))).toBe(true);
    expect(oldEvidence(base({ recipesHaveNote: true, folderAuto: false }))).toBe(false);
  });
  it("(b) a default-named list note at the top with entries (also unread), not an empty one", () => {
    expect(oldEvidence(base({ topNotes: ["Einkaufsliste.md"] }))).toBe(true);
    expect(oldEvidence(base({ topNotes: ["Shopping list.md"], entriesOf: () => 0 }))).toBe(false);
    expect(oldEvidence(base({ topNotes: ["Meal plan.md"], entriesOf: () => undefined }))).toBe(true);
    expect(oldEvidence(base({ topNotes: ["Kundenkarten.md"] }))).toBe(true);
    expect(oldEvidence(base({ topNotes: ["Läden.md"] }))).toBe(true);
    expect(oldEvidence(base({ topNotes: ["Ideen.md"] }))).toBe(false);
  });
  it("(b) a key with an explicit path names a place that is no evidence", () => {
    const keys = { shoppingList: false, mealPlan: true, storesNote: true, cardsNote: true };
    expect(oldEvidence(base({ topNotes: ["Einkaufsliste.md"], keyAtDefault: keys }))).toBe(false);
  });
  it("(b) the Stores and cards notes lie next to the list: only while the list key is at default", () => {
    const keys = { shoppingList: false, mealPlan: true, storesNote: true, cardsNote: true };
    expect(oldEvidence(base({ topNotes: ["Läden.md", "Kundenkarten.md"], keyAtDefault: keys }))).toBe(false);
  });
  it("(c) any note in the top-level Prices or Preise while the Stores and list keys are at default", () => {
    expect(oldEvidence(base({ pricesHaveNote: true }))).toBe(true);
    const explicit = { shoppingList: true, mealPlan: true, storesNote: false, cardsNote: true };
    expect(oldEvidence(base({ pricesHaveNote: true, keyAtDefault: explicit }))).toBe(false);
    const list = { shoppingList: false, mealPlan: true, storesNote: true, cardsNote: true };
    expect(oldEvidence(base({ pricesHaveNote: true, keyAtDefault: list }))).toBe(false);
  });
  it("(d) only a note with the receipt marker gives evidence; there is none until ADR 0014 is implemented", () => {
    expect(oldEvidence(base({ receiptsMarked: true }))).toBe(true);
    expect(oldEvidence(base())).toBe(false);
  });
});

describe("the recipe folder of the layout", () => {
  it("is the layout's place, or the other layout's folder when only that one holds notes", () => {
    expect(recipeFolderOf("tree")).toBe("Better Cooking/Recipes");
    expect(recipeFolderOf("old")).toBe("Recipes");
    expect(automaticRecipeFolder("old", true, true)).toBe("old");
    expect(automaticRecipeFolder("old", false, true)).toBe("tree");
    expect(automaticRecipeFolder("tree", false, true)).toBe("old");
    expect(automaticRecipeFolder("tree", false, false)).toBe("tree");
    expect(automaticRecipeFolder("old", false, false)).toBe("old");
  });
});

describe("affectsLayout: only path tests", () => {
  it("is true for the candidate places, their parents, the tree folder itself and a default-named top-level note", () => {
    for (const p of [
      "Recipes",
      "Recipes/A.md",
      "recipes/a.md",
      "Prices",
      "Preise/Aldi.md",
      "Privat",
      "Private/Receipts/x.md",
      "Better Cooking",
      "Einkaufsliste.md",
      "Loyalty cards.md",
    ])
      expect(affectsLayout(p, "other"), p).toBe(true);
  });
  it("is true for a rename from or to a candidate place", () => {
    expect(affectsLayout("Meine/A.md", "other", "Recipes/A.md")).toBe(true);
    expect(affectsLayout("Recipes/A.md", "other", "Meine/A.md")).toBe(true);
  });
  it("is false elsewhere, also below the tree except its recipe folder (which only the folder fallback reads)", () => {
    for (const p of [
      "Notes/a.md",
      "Journal.md",
      "Ideen/Einkaufsliste.md",
      "Better Cooking/Shopping list.md",
      "Better Cooking/Prices/A.md",
    ])
      expect(affectsLayout(p, "other"), p).toBe(false);
    expect(affectsLayout("Better Cooking/Recipes/A.md", "other")).toBe(true);
  });
  it("a change of a note's text matters only for a default-named list note at the top", () => {
    expect(affectsLayout("Shopping list.md", "modify")).toBe(true);
    expect(affectsLayout("Recipes/A.md", "modify")).toBe(false);
    expect(affectsLayout("Notes/a.md", "modify")).toBe(false);
  });
});
