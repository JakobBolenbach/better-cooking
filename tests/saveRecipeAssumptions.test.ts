import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({ normalizePath: (p: string) => p, requestUrl: vi.fn() }));

import { saveRecipe } from "../src/localImport";
import { savedMessage } from "../src/localImport";
import { planRefetch } from "../src/refetch";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { recipeNote } from "../src/recipeNote";
import { setLanguage } from "../src/i18n";
import type { SchemaRecipe } from "../src/schemaorg";

const app = () => ({
  vault: {
    getFolderByPath: () => ({ children: [] }),
    getRoot: () => ({ children: [] }),
    getAbstractFileByPath: () => null,
    create: async (path: string) => ({ path }),
  },
});
const recipe = (step: string): SchemaRecipe => ({
  title: "Pizza",
  ingredients: ["500 g Mehl"],
  steps: [{ text: step }],
  images: [],
});

describe("an import is announced as the note it wrote", () => {
  it("a note that assumed steps made partial is reported as partial", async () => {
    const saved = await saveRecipe(app() as never, "Recipes", recipe("Backen. (Annahme: Zeit fehlt)"), {});
    expect(saved.status === "gespeichert" && saved.state).toBe("teilweise");
    setLanguage("en");
    expect(savedMessage({ state: "teilweise", title: "Pizza" })).toContain("incomplete");
  });

  it("a complete note stays complete", async () => {
    const saved = await saveRecipe(app() as never, "Recipes", recipe("Backen."), {});
    expect(saved.status === "gespeichert" && saved.state).toBe("fertig");
  });
});

describe("Fetch again without an improvement", () => {
  it("lists the state change when assumptions make the note partial", () => {
    const old = recipeNote(recipe("Backen."), { today: "2026-12-01", format: DEFAULT_FORMAT });
    const plan = planRefetch(old, recipe("Backen. (Annahme: Zeit fehlt)"), {
      format: DEFAULT_FORMAT,
      today: "2026-12-02",
      replace: [],
    });
    expect(plan.changes.filter((c) => c.part === "state")).toHaveLength(1);
    expect(plan.text).toContain("1 von 1 Schritten angenommen.");
  });
});
