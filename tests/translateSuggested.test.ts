// A translation of a recipe the own AI invented stays `suggested` (ADR 0008, #249): the translation changes the
// language, not the origin. A translation of any other recipe says `ai`.
import { beforeEach, describe, expect, it, vi } from "vitest";

let answer = { status: 200, json: {} as unknown };
vi.mock("obsidian", () => ({ requestUrl: async () => answer }));
const vias: unknown[] = [];
const credits: (string | undefined)[] = [];
vi.mock("../src/localImport", () => ({
  loadPage: async () => ({ error: "no" }),
  saveRecipe: async (_a: unknown, _f: string, r: { title: string }, o: { via?: unknown; coverCredit?: string }) => {
    vias.push(o.via);
    credits.push(o.coverCredit);
    return { status: "gespeichert", path: "Recipes/T.md", title: r.title, state: "fertig" };
  },
}));

import { translateWithAi } from "../src/aiImport";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { parseRecipe } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { setLanguage } from "../src/i18n";
import type { SchemaRecipe } from "../src/schemaorg";

const schema: SchemaRecipe = {
  title: "Soup",
  ingredients: ["1 egg"],
  steps: [{ text: "Cook it." }],
  images: [],
};
const original = (via?: "suggested" | "page") =>
  parseRecipe("Recipes/Soup.md", recipeNote(schema, { today: "2026-12-01", format: DEFAULT_FORMAT, via }), 1);
const ai = { provider: "openai" as const, endpoint: "https://api.example.org/v1", model: "m" };

beforeEach(() => {
  setLanguage("en");
  vias.length = 0;
  credits.length = 0;
  const t = { title: "Suppe", groups: [{ ingredients: ["1 Ei"] }], steps: [{ text: "Kochen." }], tips: [] };
  answer = { status: 200, json: { choices: [{ message: { role: "assistant", content: JSON.stringify(t) } }] } };
});

describe("translateWithAi and the way of reading", () => {
  it("keeps `suggested` for a recipe the AI invented", async () => {
    const r = await translateWithAi({} as never, "R", ai, "k", original("suggested"), "German", [], DEFAULT_FORMAT);
    expect(r.status).toBe("gespeichert");
    expect(vias).toEqual(["suggested"]);
  });
  it("says `ai` for every other recipe", async () => {
    await translateWithAi({} as never, "R", ai, "k", original("page"), "German", [], DEFAULT_FORMAT);
    expect(vias).toEqual(["ai"]);
  });
  it("takes the credit line of the cover along, so the translation names the author or the AI too", async () => {
    const note = recipeNote(schema, {
      image: "Soup Titelbild.jpg",
      today: "2026-12-01",
      format: DEFAULT_FORMAT,
      coverCredit: "> Photo: “Soup” by Jane, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)",
    });
    const orig = parseRecipe("Recipes/Soup.md", note, 1);
    await translateWithAi({} as never, "R", ai, "k", orig, "German", [], DEFAULT_FORMAT);
    expect(credits).toEqual(["> Photo: “Soup” by Jane, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)"]);
  });
});
