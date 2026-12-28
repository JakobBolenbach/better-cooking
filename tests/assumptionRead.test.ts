// The reading path parses a note once (#720): the view hands its parsed recipe to the assumption part.
import { describe, expect, it, vi } from "vitest";

const parses = vi.hoisted(() => ({ count: 0 }));
vi.mock("../src/parse", async (original) => {
  const real = await original<typeof import("../src/parse")>();
  return {
    ...real,
    parseRecipe: (...args: Parameters<typeof real.parseRecipe>) => {
      parses.count++;
      return real.parseRecipe(...args);
    },
  };
});

import { DEFAULT_FORMAT } from "../src/noteFormat";
import { parseRecipe } from "../src/parse";
import { assumptionsOf } from "../src/recipeReader";

const text = `---\ntyp: rezept\nimport: fertig\n---\n# Pizza\n\n## Schritte\n1. Kneten.\n2. Backen. (Annahme: Zeit fehlt)\n`;

describe("assumptionsOf with the recipe the view has parsed", () => {
  it("gives state and assumption line without another parse", () => {
    const recipe = parseRecipe("x.md", text, 0, DEFAULT_FORMAT.fields);
    parses.count = 0;
    const view = assumptionsOf(text, DEFAULT_FORMAT, recipe);
    expect(parses.count).toBe(0);
    expect(view).toMatchObject({ importState: "teilweise", assumptions: { assumed: 1, total: 2 } });
    expect(view.assumptions?.stepsHash).toBeTruthy();
  });
});
