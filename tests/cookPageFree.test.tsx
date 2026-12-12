// @vitest-environment jsdom
// "What can I cook?" with free text (#249): a sentence is read into chips ("Understood: …") that can be removed, the
// results follow the chips, and with an own AI "Suggest recipes" replaces them with the list it read and adds ideas, on a click only (#593).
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
const type = (text: string) =>
  act(() => {
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    box.value = text;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const chips = () => [...g.root.querySelectorAll(".rz-da-chip > span:not(.rz-da-chip-marke)")].map((e) => e.textContent);
/** The visible result line under the button (never the clipped screen-reader region). */
const note = () => g.root.querySelector(".rz-da-ki-ergebnis")?.textContent;
const titles = () => [...g.root.querySelectorAll(".rz-da-titel")].map((e) => e.textContent);
const sentence = "I still have some tomatoes, half a pack of spaghetti and cream";

describe("free text", () => {
  it("has a big field, and shows nothing understood before something is typed", async () => {
    await mount();
    expect(g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!.rows).toBeGreaterThanOrEqual(4);
    expect(g.root.querySelector(".rz-da-verstanden")).toBeNull();
  });
  it("shows what was understood as chips and lists the recipes for them", async () => {
    await mount();
    await type(sentence);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream"]);
    expect(titles()).toEqual(["Cream pasta", "Tomato pasta"]);
  });
  it("says so when nothing was understood", async () => {
    await mount();
    await type("I still have some");
    expect(g.text()).toContain("No ingredient understood yet.");
  });
  it("takes a chip away with its cross, and the results follow", async () => {
    await mount();
    await type(sentence);
    const cross = g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove cream"]')!;
    await act(() => cross.click());
    expect(chips()).toEqual(["tomatoes", "spaghetti"]);
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("cream removed.");
    expect(titles()).toEqual(["Tomato pasta", "Cream pasta"]);
    expect(g.root.querySelector(".rz-da-karte:last-child")?.textContent).toContain("Missing: cream, ham");
  });
  it("does not count what the sentence says is not there", async () => {
    await mount();
    await type("I have spaghetti but no cream");
    expect(chips()).toEqual(["spaghetti"]);
  });
});

const one: Idea = { title: "Ham salad", description: "Quick.", uses: ["ham"], missing: ["salt"] };
const ok = (items: string[], ideas: Idea[] = [one]) => vi.fn<Suggest>().mockResolvedValue({ ok: true, items, ideas });

describe("suggest recipes: reading and ideas in one click", () => {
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
  it("sends the text in one request and replaces the chips with the AI's list; a chip can be removed", async () => {
    const suggest = ok(["spaghetti", "ham"]);
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenCalledTimes(1);
    expect(suggest).toHaveBeenCalledWith(sentence, [], [], undefined);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
    expect(chips()).toEqual(["spaghetti", "ham"]);
    expect(titles()).toEqual(["Cream pasta", "Tomato pasta"]);
    expect(g.root.querySelector(".rz-da-idee strong")?.textContent).toBe("Ham salad");
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove ham"]')!.click());
    expect(chips()).toEqual(["spaghetti"]);
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
  });
  it("shows what an idea uses against the chips as they are now: a chip taken away is missing", async () => {
    await mount(ok(["spaghetti", "ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    const card = () => g.root.querySelector(".rz-da-idee")!.textContent;
    expect(card()).toContain("Uses: ham");
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove ham"]')!.click());
    expect(card()).toContain("Uses nothing from your list");
    expect(card()).toContain("Missing: ham");
  });
  it("keeps the ingredients and says so when the answer has no new ideas", async () => {
    await mount(ok(["spaghetti", "ham"], []));
    await type(sentence);
    await g.click("Suggest recipes");
    expect(chips()).toEqual(["spaghetti", "ham"]);
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("Your AI suggested no ideas. Try again.");
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
  });
  it("keeps a chip that was taken away away, also for a changed text, until the field is emptied", async () => {
    const suggest = vi
      .fn<Suggest>()
      .mockResolvedValueOnce({ ok: true, items: ["spaghetti", "ham"], ideas: [one] })
      .mockResolvedValueOnce({ ok: true, items: ["spaghetti", "ham"], ideas: [{ ...one, title: "Other" }] })
      .mockResolvedValueOnce({ ok: true, items: ["spaghetti", "ham"], ideas: [one] })
      .mockResolvedValueOnce({ ok: true, items: ["spaghetti", "ham"], ideas: [one] });
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove ham"]')!.click());
    await g.click("More suggestions");
    expect(suggest).toHaveBeenLastCalledWith(sentence, ["Ham salad"], ["ham"], undefined);
    expect(chips()).toEqual(["spaghetti"]);
    await type(`${sentence}!`);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenLastCalledWith(`${sentence}!`, [], ["ham"], undefined);
    expect(chips()).toEqual(["spaghetti"]);
    await type("");
    await type(sentence);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenLastCalledWith(sentence, [], [], undefined);
    expect(chips()).toEqual(["spaghetti", "ham"]);
  });
  it("sends a chip read from the text and taken away as not at home with the first click", async () => {
    const suggest = ok(["tomatoes", "spaghetti"]);
    await mount(suggest);
    await type(sentence);
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove cream"]')!.click());
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenCalledWith(sentence, [], ["cream"], undefined);
  });
  it("shows an error like the other AI features and keeps the reading of the text", async () => {
    const suggest = vi.fn<Suggest>().mockResolvedValue({ ok: false, message: "The AI refused the key." });
    await mount(suggest);
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI refused the key.");
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream"]);
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
    await type(`${sentence}, ham`);
    expect(g.root.querySelector('[role="alert"]')).toBeNull();
  });
  it("goes back to the reading of the text and drops the ideas when the text changes", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(`${sentence} and ham`);
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream", "ham"]);
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
    expect(note()).toContain("ingredients are read without AI again");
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
    expect(chips()).toEqual(["eggs"]);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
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
    expect(note()).toBe("Your AI found 1 more ingredient: ham. It left out: tomatoes, cream.");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Your AI suggested 1 idea.");
  });
  it("shows an error when the request itself fails", async () => {
    await mount(() => Promise.reject(new Error("boom")));
    await type(sentence);
    await g.click("Suggest recipes");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI could not be asked. Try again.");
  });
});

describe("the visible result of the AI (#264)", () => {
  it("says what the AI added, in a line the user sees, and marks the added chips", async () => {
    await mount(ok(["tomatoes", "spaghetti", "cream", "ham", "Eggs"]));
    await type(sentence);
    await g.click("Suggest recipes");
    expect(note()).toBe("Your AI found 2 more ingredients: ham, Eggs.");
    expect(g.root.querySelector('.rz-da-ki-ergebnis[role="status"]')).not.toBeNull();
    expect(g.root.querySelector(".rz-da-ki-ergebnis")?.closest(".rz-sr")).toBeNull();
    const marked = [...g.root.querySelectorAll(".rz-da-chip-ki")].map((e) => e.querySelector("span")?.textContent);
    expect(marked).toEqual(["ham", "Eggs"]);
    expect(g.root.querySelector(".rz-da-chip-marke")?.textContent).toBe("+ AI");
  });
  it("says that the AI reads the same when only the spelling differs", async () => {
    await mount(ok(["Tomato", "Spaghetti", "Cream"]));
    await type("tomatoes, spaghetti, cream");
    await g.click("Suggest recipes");
    expect(note()).toBe("Your AI reads the same as the plugin.");
    expect(g.root.querySelector(".rz-da-chip-ki")).toBeNull();
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
  });
  it("names what the AI left out when it adds nothing", async () => {
    await mount(ok(["spaghetti"]));
    await type("tomatoes, spaghetti");
    await g.click("Suggest recipes");
    expect(note()).toBe("Your AI found no more ingredients and left out: tomatoes.");
  });
  it("keeps the AI's reading when an input event leaves the text as it is", async () => {
    await mount(ok(["spaghetti", "ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(sentence);
    expect(chips()).toEqual(["spaghetti", "ham"]);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
    expect(note()).toContain("more ingredient");
  });
  it("keeps saying that the reading is back to without AI while typing goes on, until something new happens", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(`${sentence} and ham`);
    expect(note()).toContain("without AI again");
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
    await type(`${sentence} and ham, eggs`);
    await type(`${sentence} and ham, eggs, butter`);
    expect(note()).toContain("without AI again");
    await g.click("Suggest recipes");
    expect(note()).not.toContain("without AI again");
    await type("");
    expect(note()).toBe("");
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
