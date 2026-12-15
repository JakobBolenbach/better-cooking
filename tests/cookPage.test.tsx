// @vitest-environment jsdom
// The page "What can I cook?" (#198): typing what is at home lists the fitting recipes, the missing items go to the
// shopping list without what is at home, and the page is reached from the navigation. Self-written test recipes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CookPage } from "../src/ui/cookPage";
import { parseRecipe } from "../src/parse";
import type { RecipeView } from "../src/types";
import { useGuide } from "./setupHarness";

const g = useGuide();
const recipe = (title: string, lines: string[]): RecipeView => ({
  ...parseRecipe(
    `Recipes/${title}.md`,
    `---\ntyp: rezept\n---\n# ${title}\n\n## Zutaten\n${lines.map((l) => `- ${l}`).join("\n")}\n\n## Schritte\n1. Kochen\n`,
    1,
  ),
  imageSrcs: [],
});
const soup = recipe("Tomato soup", ["1 onion", "800 g canned tomatoes", "salt", "2 tbsp olive oil"]);
const omelette = recipe("Omelette", ["3 eggs", "50 ml milk", "1 tbsp butter"]);

const mount = async (over: Partial<Parameters<typeof CookPage>[0]> = {}) => {
  const p = { recipes: [soup, omelette], onRecipe: vi.fn(), onShop: vi.fn(), onBack: vi.fn(), ...over };
  await act(() => render(h(CookPage, p), g.root));
  return p;
};
const type = (text: string) =>
  act(() => {
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    box.value = text;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const cards = () => [...g.root.querySelectorAll<HTMLElement>(".rz-da-karte")];

describe("What can I cook?", () => {
  it("shows nothing before something is typed, and says that the basics are taken as there", async () => {
    await mount();
    expect(cards()).toHaveLength(0);
    expect(g.text()).toContain("Salt, pepper, water and oil are taken as there.");
    expect(g.root.querySelector('[role="status"]')?.textContent).toBe("");
  });
  it("lists the recipes that use what is there, with the count and what is missing", async () => {
    await mount();
    await type("tomatoes, onions, eggs");
    expect(g.root.querySelector('[role="status"]')?.textContent).toBe("2 of your recipes match");
    expect(cards().map((c) => c.querySelector(".rz-da-titel")?.textContent)).toEqual(["Tomato soup", "Omelette"]);
    expect(cards()[0].textContent).toContain("2 of 2 ingredients there");
    expect(cards()[0].textContent).toContain("All there");
    expect(cards()[1].textContent).toContain("Missing: milk, butter");
  });
  it("says so when no recipe fits", async () => {
    await mount();
    await type("chocolate");
    expect(g.root.querySelector('[role="status"]')?.textContent).toContain("None of your recipes uses any of it.");
  });
  it("puts what is missing on the shopping list, skipping what is there, and says it did", async () => {
    const p = await mount();
    await type("eggs");
    await g.click("Put what is missing on the shopping list");
    expect(p.onShop).toHaveBeenCalledWith("Recipes/Omelette.md", 1, ["0-0"]);
    expect(cards()[0].textContent).toContain("On the shopping list");
    expect(g.button("Put what is missing on the shopping list")).toBeUndefined();
  });
  it("a tap on the title opens the recipe; a recipe with all there offers no shopping", async () => {
    const p = await mount();
    await type("tomatoes, onions");
    expect(g.button("Put what is missing on the shopping list")).toBeUndefined();
    await g.click("Tomato soup");
    expect(p.onRecipe).toHaveBeenCalledWith("Recipes/Tomato soup.md");
  });
});

describe("after shopping", () => {
  it("the same button keeps the focus, says it is done, and the page announces it", async () => {
    const p = await mount();
    await type("eggs");
    const button = g.button("Put what is missing on the shopping list");
    button.focus();
    await g.click("Put what is missing on the shopping list");
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe("On the shopping list");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe(
      "What is missing for “Omelette” is on the shopping list now.",
    );
    await act(() => button.click());
    expect(p.onShop).toHaveBeenCalledTimes(1);
  });
  it("other input that changes what is missing offers shopping again", async () => {
    const p = await mount();
    await type("eggs");
    await g.click("Put what is missing on the shopping list");
    await type("eggs, butter");
    await g.click("Put what is missing on the shopping list");
    expect(p.onShop).toHaveBeenLastCalledWith("Recipes/Omelette.md", 1, ["0-0", "0-2"]);
  });
  it("names the recipe of each button and describes the field with the hint", async () => {
    await mount();
    await type("eggs");
    const button = g.button("Put what is missing on the shopping list");
    expect(g.root.querySelector(`#${button.getAttribute("aria-describedby")}`)?.textContent).toBe("Omelette");
    const field = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    expect(g.root.querySelector(`#${field.getAttribute("aria-describedby")}`)?.textContent).toContain("Salt, pepper");
    expect(field.labels?.[0].textContent).toBe("What I have");
  });
});

describe("counts", () => {
  it("one ingredient in the singular, and more results than shown are said", async () => {
    const many = Array.from({ length: 32 }, (_, i) => recipe(`R${String(i).padStart(2, "0")}`, ["eggs"]));
    await mount({ recipes: many });
    await type("eggs");
    expect(cards()).toHaveLength(30);
    expect(g.root.querySelector(".rz-da-zahl")?.textContent).toBe("32 of your recipes match, here are the first 30");
    expect(cards()[0].textContent).toContain("1 of 1 ingredient there");
  });
});

describe("in the App", () => {
  it("the navigation has the page under shopping list and meal plan, and it opens", async () => {
    await g.mount({ recipes: [soup, omelette] });
    const row = [...g.root.querySelectorAll<HTMLElement>(".rz-nav-zeile")].find((e) =>
      e.textContent?.includes("What can I cook?"),
    )!;
    await act(() => row.click());
    expect(g.root.querySelector(".rz-da")).toBeTruthy();
    expect(g.root.querySelector("#rz-titel")?.textContent).toBe("What can I cook?");
  });
});
