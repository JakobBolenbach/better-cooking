// @vitest-environment jsdom
// "What can I cook?" with free text (#249): the recipes follow the plugin's reading of the sentence (no chips are shown,
// #624), and with an own AI "Suggest recipes" adds ideas, on a click only (#593).
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CookPage } from "../src/ui/cookPage";
import type { CookAsk as Suggest } from "../src/ui/useCookAi";
import type { Idea } from "../src/suggestAi";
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
const pasta = recipe("Tomato pasta", ["400 g spaghetti", "800 g tomatoes", "1 onion", "salt"]);
const cream = recipe("Cream pasta", ["400 g spaghetti", "200 ml cream", "100 g ham"]);

const mount = async (suggest?: Suggest) => {
  const ideas = suggest && { suggest, save: vi.fn(async () => ({ ok: true, path: "Recipes/New.md" })) };
  const p = { recipes: [pasta, cream], onRecipe: vi.fn(), onShop: vi.fn(), onBack: vi.fn(), ideas };
  await act(() => render(h(CookPage, p), g.root));
  return p;
};
const type = (text: string, inputType = "insertText") =>
  act(() => {
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    box.value = text;
    box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType }));
  });
/** The visible result line under the button (never the clipped screen-reader region). */
const note = () => g.root.querySelector(".rz-da-ki-ergebnis")?.textContent;
const titles = () => [...g.root.querySelectorAll(".rz-da-titel")].map((e) => e.textContent);
const sentence = "I still have some tomatoes, half a pack of spaghetti and cream";

describe("free text", () => {
  it("has a big field and no reading of the text on the page", async () => {
    await mount();
    expect(g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!.rows).toBeGreaterThanOrEqual(4);
    await type(sentence);
    expect(g.root.querySelector(".rz-da-chips")).toBeNull();
    expect(g.root.querySelector(".rz-da-verstanden")).toBeNull();
    expect(g.root.querySelector(".rz-da-entfernt")).toBeNull();
    expect(g.root.querySelector(".rz-da-feld button")).toBeNull();
  });
  it("lists the recipes for what the sentence names", async () => {
    await mount();
    await type(sentence);
    expect(titles()).toEqual(["Cream pasta", "Tomato pasta"]);
  });
  it("says so when no recipe fits", async () => {
    await mount();
    await type("I still have some");
    expect(g.text()).toContain("None of your recipes uses any of it.");
  });
  it("does not count what the sentence says is not there", async () => {
    await mount();
    await type("I have spaghetti but no cream");
    expect(g.root.querySelector(".rz-da-karte:last-child")?.textContent).toContain("Missing: tomatoes, onion");
    expect(g.root.querySelector(".rz-da-karte:first-child")?.textContent).toContain("Missing: cream");
  });
  it("reads 'außerdem' as a separator without showing anything of it", async () => {
    await mount();
    await type("I have cream besides ham");
    expect(titles()).toEqual(["Cream pasta"]);
    expect(g.root.querySelector(".rz-da-karte")?.textContent).toContain("Missing: spaghetti");
  });
});

const one: Idea = { title: "Ham salad", description: "Quick.", uses: ["ham"], missing: ["salt"] };
const ok = (items: string[], ideas: Idea[] = [one]) => vi.fn<Suggest>().mockResolvedValue({ ok: true, items, ideas });

describe("suggest recipes: ideas in one click", () => {
  it("has no button without an own AI", async () => {
    await mount();
    await type(sentence);
    expect(g.button("Suggest recipes")).toBeUndefined();
  });
  it("sends nothing before the click, and a click on an empty field says so visibly", async () => {
    const suggest = vi.fn<Suggest>();
    await mount(suggest);
    await g.click("Suggest recipes");
    expect(suggest).not.toHaveBeenCalled();
    expect(note()).toBe("Write down what you have first, then your AI can suggest recipes.");
    await type(sentence);
    expect(note()).toBe("");
    expect(suggest).not.toHaveBeenCalled();
    expect(g.text()).toContain("Sends your text to the AI you set up, when you click.");
  });
  it("sends the text in one request, shows the ideas and no list of what the AI read", async () => {
    const suggest = ok(["spaghetti", "ham"]);
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenCalledTimes(1);
    expect(suggest).toHaveBeenCalledWith(sentence, [], undefined);
    expect(g.root.querySelector(".rz-da-chips")).toBeNull();
    expect(g.text()).not.toContain("left out");
    expect(note()).toBe("");
    expect(titles()).toEqual(["Cream pasta", "Tomato pasta"]);
    expect(g.root.querySelector(".rz-da-idee strong")?.textContent).toBe("Ham salad");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Your AI suggested 1 idea.");
  });
  it("matches the recipes on the reading of the text, not on the AI's list", async () => {
    await mount(ok(["ham"]));
    await type("tomatoes, spaghetti");
    await g.click("Suggest recipes");
    expect(titles()).toEqual(["Tomato pasta", "Cream pasta"]);
  });
  it("says so when the answer has no new ideas", async () => {
    await mount(ok(["spaghetti", "ham"], []));
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("Your AI suggested no ideas. Try again.");
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
  });
  it("shows an error like the other AI features and keeps the recipes of the text", async () => {
    const suggest = vi.fn<Suggest>().mockResolvedValue({ ok: false, message: "The AI refused the key." });
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI refused the key.");
    expect(titles()).toEqual(["Cream pasta", "Tomato pasta"]);
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
    await type(`${sentence}, ham`);
    expect(g.root.querySelector('[role="alert"]')).toBeNull();
  });
  it("keeps the ideas when the text changes, with a quiet line", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(`${sentence} and eggs`);
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
    expect(note()).toBe('You changed the text. Your AI reads it again at your next click on "Suggest recipes".');
    expect(g.button("Suggest recipes")).toBeDefined();
    expect(g.button("More suggestions")).toBeUndefined();
  });
  it("keeps the answer when an input event leaves the text as it is, and clears the line when the text is the old one again", async () => {
    await mount(ok(["spaghetti", "ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(sentence);
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
    expect(g.button("More suggestions")).toBeDefined();
    await type(`${sentence} and eggs`);
    expect(note()).toContain("You changed the text");
    await type(sentence);
    expect(note()).toBe("");
  });
  it("asks again after a change with no titles, and the answer replaces the ideas; unchanged, it adds", async () => {
    const other = { ...one, title: "Other" };
    const third = { ...one, title: "Third" };
    const suggest = vi
      .fn<Suggest>()
      .mockResolvedValueOnce({ ok: true, items: ["ham"], ideas: [one] })
      .mockResolvedValueOnce({ ok: true, items: ["ham", "eggs"], ideas: [other] })
      .mockResolvedValueOnce({ ok: true, items: ["ham", "eggs"], ideas: [third] });
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    await type(`${sentence} and eggs`);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenLastCalledWith(`${sentence} and eggs`, [], undefined);
    expect([...g.root.querySelectorAll(".rz-da-idee strong")].map((e) => e.textContent)).toEqual(["Other"]);
    await g.click("More suggestions");
    expect(suggest).toHaveBeenLastCalledWith(`${sentence} and eggs`, ["Other"], undefined);
    expect([...g.root.querySelectorAll(".rz-da-idee strong")].map((e) => e.textContent)).toEqual(["Other", "Third"]);
  });
  it("resets everything when the field is emptied", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type("");
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
    expect(note()).toBe("");
    expect(g.button("Suggest recipes")).toBeDefined();
  });
  it("drops an answer for a text that was changed while the AI was working", async () => {
    let answer: (r: Awaited<ReturnType<Suggest>>) => void = () => undefined;
    const suggest: Suggest = () => new Promise((resolve) => (answer = resolve));
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.button("AI is thinking …").getAttribute("aria-disabled")).toBe("true");
    await type("eggs");
    await act(async () => {
      answer({ ok: true, items: ["ham"], ideas: [one] });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
    expect(note()).toContain("The text changed while your AI was working");
  });
  it("announces the ideas; a click without text does nothing", async () => {
    const suggest = ok(["spaghetti", "ham"]);
    await mount(suggest);
    await g.click("Suggest recipes");
    expect(suggest).not.toHaveBeenCalled();
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Your AI suggested 1 idea.");
  });
  it("keeps saying that the AI has not read the change while typing goes on, until something new happens", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(`${sentence} and ham`);
    expect(note()).toContain("You changed the text");
    await type(`${sentence} and ham, eggs`);
    await type(`${sentence} and ham, eggs, butter`);
    expect(note()).toContain("You changed the text");
    await g.click("Suggest recipes");
    expect(note()).not.toContain("You changed the text");
    await type("");
    expect(note()).toBe("");
  });
  it("shows an error when the request itself fails", async () => {
    await mount(() => Promise.reject(new Error("boom")));
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI could not be asked. Try again.");
  });
  it("shows no note for an answer to a field that was emptied during the request", async () => {
    let answer: (r: Awaited<ReturnType<Suggest>>) => void = () => undefined;
    await mount(() => new Promise((res) => (answer = res)));
    await type("hmm what could i possibly cook tonight");
    await g.click("Suggest recipes");
    await type("");
    await act(async () => answer({ ok: true, items: ["ham"], ideas: [one] }));
    expect(note()).toBe("");
  });
});
