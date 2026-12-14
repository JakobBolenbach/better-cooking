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
const type = (text: string, inputType = "insertText") =>
  act(() => {
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    box.value = text;
    box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType }));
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

describe("a chip and the text (#600)", () => {
  const field = () => g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!.value;
  const cross = (name: string) =>
    act(() => g.root.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name}"]`)!.click());
  it("takes the name out of the text when it is an entry of its own, and typing it again gives the chip", async () => {
    await mount();
    await type("tomatoes, spaghetti, cream");
    await cross("spaghetti");
    expect(field()).toBe("tomatoes, cream");
    expect(chips()).toEqual(["tomatoes", "cream"]);
    await type("tomatoes, cream, Spaghetti");
    expect(chips()).toEqual(["tomatoes", "cream", "Spaghetti"]);
  });
  it("keeps a name that is no entry of its own as taken away, until it is typed again", async () => {
    await mount();
    await type(sentence);
    await cross("cream");
    expect(field()).toBe(sentence);
    expect(chips()).toEqual(["tomatoes", "spaghetti"]);
    await type(`${sentence}, ham`);
    expect(chips()).toEqual(["tomatoes", "spaghetti", "ham"]);
    await type("I still have some tomatoes, half a pack of spaghetti");
    expect(chips()).toEqual(["tomatoes", "spaghetti"]);
    await type(`${sentence}, cream`);
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream"]);
  });
  it("takes a chip of the AI's list out of the text too, and keeps the ideas", async () => {
    await mount(ok(["tomatoes", "ham"]));
    await type("tomatoes, cream");
    await g.click("Suggest recipes");
    await cross("tomatoes");
    expect(field()).toBe("cream");
    expect(chips()).toEqual(["ham"]);
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
  });
});

describe("a cross after an answer of the AI (#600)", () => {
  const field = () => g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!.value;
  const cross = (name: string) =>
    act(() => g.root.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name}"]`)!.click());
  it("is no change of the text for the AI: More suggestions stays, no note, the ideas stay, also on the last chip", async () => {
    const suggest = ok(["tomato", "cream"]);
    await mount(suggest);
    await type("tomatoes, cream");
    await g.click("Suggest recipes");
    await cross("tomato");
    expect(field()).toBe("cream");
    expect(chips()).toEqual(["cream"]);
    expect(note()).not.toContain("You changed the text");
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
    await cross("cream");
    expect(field()).toBe("");
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
    await type("cream");
    await type("");
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
  });
  it("sends the name as not at home with the next click and keeps More suggestions", async () => {
    const suggest = ok(["tomato", "cream"]);
    await mount(suggest);
    await type("tomatoes, cream");
    await g.click("Suggest recipes");
    await cross("tomato");
    await g.click("More suggestions");
    expect(suggest).toHaveBeenLastCalledWith("cream", ["Ham salad"], ["tomato"], undefined);
  });
  it("says that the chip is removed once, and puts the focus on the next cross", async () => {
    await mount();
    await type("tomatoes, cream, eggs");
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    await cross("tomatoes");
    expect(
      [...g.root.querySelectorAll('[role="status"]')].filter((e) => e.textContent === "tomatoes removed."),
    ).toHaveLength(1);
    expect(box).not.toBe(document.activeElement);
    expect(document.activeElement).toBe(g.root.querySelector('button[aria-label="Remove cream"]'));
  });
  it("after a typed entry the cross is a normal change: the typed chip stays and the next click replaces", async () => {
    const suggest = ok(["tomato", "egg"]);
    await mount(suggest);
    await type("tomatoes, eggs");
    await g.click("Suggest recipes");
    await type("tomatoes, eggs, butter");
    await cross("egg");
    expect(field()).toBe("tomatoes, butter");
    expect(chips()).toEqual(["tomato", "butter"]);
    expect(g.button("Suggest recipes")).toBeDefined();
    expect(note()).toContain("You changed the text");
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenLastCalledWith("tomatoes, butter", [], ["egg"], undefined);
  });
  it("keeps the note right when the cross undoes what was typed since the answer", async () => {
    await mount(ok(["tomato", "ham"]));
    await type("tomatoes, eggs");
    await g.click("Suggest recipes");
    const line = note();
    await type("tomatoes, eggs, butter");
    expect(note()).toContain("You changed the text");
    await cross("butter");
    expect(field()).toBe("tomatoes, eggs");
    expect(note()).toBe(line);
    expect(g.button("More suggestions")).toBeDefined();
  });
  it("works out the line of the answer again when the cross takes away a chip it names", async () => {
    await mount(ok(["tomato", "x"]));
    await type("tomatoes, x");
    await g.click("Suggest recipes");
    expect(note()).toBe("Your AI found 1 more ingredient: x.");
    await cross("x");
    expect(field()).toBe("tomatoes");
    expect(note()).toBe("");
  });
  it("keeps a chip away for a compound typed after it, and brings it back only as a word of its own", async () => {
    const suggest = ok(["butter", "egg"]);
    await mount(suggest);
    await type("butter, eggs");
    await g.click("Suggest recipes");
    await cross("butter");
    for (const t of ["eggs, b", "eggs, butterm", "eggs, buttermilk"]) await type(t);
    expect(chips()).toEqual(["egg", "buttermilk"]);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenLastCalledWith("eggs, buttermilk", [], ["butter"], undefined);
    await type("eggs, butter");
    expect(chips()).toContain("butter");
    await type("eggs, butterm");
    expect(chips()).not.toContain("butter");
  });
  const removedLine = () => g.root.querySelector(".rz-da-entfernt")?.textContent;
  const back = (name: string) =>
    act(() => g.root.querySelector<HTMLButtonElement>(`button[aria-label="Bring back ${name}"]`)!.click());
  it("lists the names taken away; a name typed again in a sentence shows its chip again, without AI", async () => {
    await mount();
    await type("mushrooms, tomatoes");
    await cross("mushrooms");
    expect(removedLine()).toBe("Removed:mushrooms");
    expect(chips()).toEqual(["tomatoes"]);
    await type("tomatoes and mushrooms");
    expect(removedLine()).toBeUndefined();
    expect(chips()).toEqual(["tomatoes", "mushrooms"]);
  });
  it("keeps a name away while the text is changed on the way, in a negation or in a longer name", async () => {
    await mount();
    await type("I have mushrooms and tomatoes");
    await cross("mushrooms");
    for (const t of [
      "I have mush and tomatoes",
      "I have mushroom and tomatoes",
      "I have fmushrooms and tomatoes",
      "I have and tomatoes",
      "I have mushrooms and tomatoes",
      "I have mushrooms and tomatoes. No mushrooms left",
    ]) {
      await type(t);
      expect(chips(), t).toContain("tomatoes");
      expect(chips(), t).not.toContain("mushrooms");
      expect(chips(), t).not.toContain("mushroom");
      expect(removedLine(), t).toBe("Removed:mushrooms");
    }
    await type("I have mushrooms and tomatoes, mushrooms");
    expect(chips()).toEqual(["mushrooms", "tomatoes"]);
    await type("");
    await type("eggs, butter");
    await cross("butter");
    await type("eggs, peanut butter");
    expect(chips()).toEqual(["eggs", "peanut butter"]);
    expect(removedLine()).toBe("Removed:butter");
  });
  it("brings a name back with its button: the entry the cross took out returns, the chip and the focus follow", async () => {
    await mount();
    await type("mushrooms, tomatoes");
    await cross("mushrooms");
    expect(field()).toBe("tomatoes");
    await back("mushrooms");
    expect(field()).toBe("tomatoes\nmushrooms");
    expect(chips()).toEqual(["tomatoes", "mushrooms"]);
    expect(removedLine()).toBeUndefined();
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("mushrooms brought back.");
    expect(document.activeElement).toBe(g.root.querySelector('button[aria-label="Remove mushrooms"]'));
  });
  it("brings a name back that the text still reads in a sentence: the text stays, the chip shows", async () => {
    await mount();
    await type("I have mushrooms and tomatoes");
    await cross("mushrooms");
    expect(chips()).toEqual(["tomatoes"]);
    await back("mushrooms");
    expect(field()).toBe("I have mushrooms and tomatoes");
    expect(chips()).toEqual(["mushrooms", "tomatoes"]);
    expect(document.activeElement).toBe(g.root.querySelector('button[aria-label="Remove mushrooms"]'));
  });
  it("puts the entry back where it is read: not behind a negation, a need or a marked list", async () => {
    await mount();
    for (const [text, want] of [
      ["mushrooms, tomatoes, but no eggs", "tomatoes, but no eggs\nmushrooms"],
      ["- mushrooms\n- tomatoes\n", "- tomatoes\n- mushrooms"],
      ["1. mushrooms\n2. tomatoes", "2. tomatoes\n3. mushrooms"],
    ]) {
      await type("");
      await type(text);
      await cross("mushrooms");
      await back("mushrooms");
      expect(field()).toBe(want);
      expect(chips()).toContain("mushrooms");
    }
  });
  it("says truthfully when bring-back leaves the text as it is and no chip shows", async () => {
    await mount();
    await type(`mushrooms, ${"tomatoes, ".repeat(500)}`);
    await cross("mushrooms");
    const before = field();
    await back("mushrooms");
    expect(field()).toBe(before);
    expect(chips()).not.toContain("mushrooms");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("mushrooms is no longer marked as removed.");
  });
  it("keeps a name away for a pasted or replaced text that still holds it, and until the field is emptied", async () => {
    await mount();
    await type("I have mushrooms and tomatoes");
    await cross("mushrooms");
    await type("I have mushrooms, tomatoes and eggs", "insertFromPaste");
    expect(chips()).not.toContain("mushrooms");
    await type("I have mushrooms, tomatoes, eggs, rice", "insertReplacementText");
    expect(chips()).not.toContain("mushrooms");
    expect(removedLine()).toBe("Removed:mushrooms");
    await type("");
    await type("I have mushrooms and tomatoes");
    expect(chips()).toContain("mushrooms");
  });
  it("brings back an AI chip that has no entry in the text: the chip shows and it is announced", async () => {
    await mount(ok(["spaghetti", "ham"]));
    await type("I have spaghetti and something");
    await g.click("Suggest recipes");
    expect(chips()).toEqual(["spaghetti", "ham"]);
    await cross("ham");
    expect(chips()).toEqual(["spaghetti"]);
    const text = field();
    await back("ham");
    expect(field()).toBe(text);
    expect(chips()).toEqual(["spaghetti", "ham"]);
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("ham brought back.");
  });
  it("with an AI answer: a name typed again shows its chip, and bring-back changes the text", async () => {
    const suggest = vi
      .fn<Suggest>()
      .mockResolvedValueOnce({ ok: true, items: ["mushrooms", "tomatoes"], ideas: [one] })
      .mockResolvedValueOnce({ ok: true, items: ["tomatoes"], ideas: [one] });
    await mount(suggest);
    await type("mushrooms, tomatoes");
    await g.click("Suggest recipes");
    await cross("mushrooms");
    expect(chips()).toEqual(["tomatoes"]);
    expect(note()).toBe("");
    await g.click("More suggestions");
    expect(suggest).toHaveBeenLastCalledWith("tomatoes", ["Ham salad"], ["mushrooms"], undefined);
    expect(note()).toBe("");
    await type("tomatoes and mushrooms");
    expect(chips()).toEqual(["tomatoes", "mushrooms"]);
    expect(removedLine()).toBeUndefined();
    await type("tomatoes");
    await cross("tomatoes");
    await type("mushrooms, tomatoes");
    await cross("mushrooms");
    expect(field()).toBe("tomatoes");
    await back("mushrooms");
    expect(field()).toBe("tomatoes\nmushrooms");
    expect(chips()).toEqual(["tomatoes", "mushrooms"]);
    expect(note()).toContain("You changed the text");
  });
  it("does not report a name the user removed as left out by the AI", async () => {
    await mount(ok(["spaghetti"]));
    await type("spaghetti, ham");
    await cross("ham");
    await g.click("Suggest recipes");
    expect(note()).toBe("");
    expect(chips()).toEqual(["spaghetti"]);
  });
  it("does nothing while the AI works", async () => {
    let answer: (r: Awaited<ReturnType<Suggest>>) => void = () => undefined;
    await mount(() => new Promise((res) => (answer = res)));
    await type("tomatoes, cream");
    await g.click("Suggest recipes");
    const x = g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove cream"]')!;
    expect(x.getAttribute("aria-disabled")).toBe("true");
    await act(() => x.click());
    expect(field()).toBe("tomatoes, cream");
    await act(async () => {
      answer({ ok: true, items: ["cream"], ideas: [one] });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(chips()).toEqual(["cream"]);
  });
});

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
  it("keeps the ideas and the AI's reading when the text changes, with the change on top and a quiet line", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type(`${sentence} and eggs`);
    expect(chips()).toEqual(["ham", "eggs"]);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
    expect(g.root.querySelector(".rz-da-idee")).not.toBeNull();
    expect(note()).toBe('You changed the text. Your AI reads it again at your next click on "Suggest recipes".');
    expect(g.button("Suggest recipes")).toBeDefined();
    expect(g.button("More suggestions")).toBeUndefined();
  });
  it("drops an entry that is deleted from the text, and brings the old reading back with the old text", async () => {
    await mount(ok(["tomatoes", "ham"]));
    await type("tomatoes, cream, eggs");
    await g.click("Suggest recipes");
    await type("tomatoes, cream");
    expect(chips()).toEqual(["tomatoes", "ham"]);
    await type("tomatoes, cream, eggs");
    expect(chips()).toEqual(["tomatoes", "ham"]);
    expect(note()).toBe("Your AI found 1 more ingredient: ham. It left out: cream, eggs.");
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
    expect(suggest).toHaveBeenLastCalledWith(`${sentence} and eggs`, [], [], undefined);
    expect([...g.root.querySelectorAll(".rz-da-idee strong")].map((e) => e.textContent)).toEqual(["Other"]);
    expect(note()).toContain("more ingredient");
    await g.click("More suggestions");
    expect(suggest).toHaveBeenLastCalledWith(`${sentence} and eggs`, ["Other"], [], undefined);
    expect([...g.root.querySelectorAll(".rz-da-idee strong")].map((e) => e.textContent)).toEqual(["Other", "Third"]);
  });
  it("resets everything when the field is emptied", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Suggest recipes");
    await type("");
    expect(g.root.querySelector(".rz-da-idee")).toBeNull();
    expect(note()).toBe("");
    await type("eggs");
    expect(chips()).toEqual(["eggs"]);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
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
  it("says nothing when the AI reads the same, only the spelling differs", async () => {
    await mount(ok(["Tomato", "Spaghetti", "Cream"]));
    await type("tomatoes, spaghetti, cream");
    await g.click("Suggest recipes");
    expect(note()).toBe("");
    expect(g.root.querySelector(".rz-da-chip-ki")).toBeNull();
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
  });
  it("names what the AI left out when it adds nothing", async () => {
    await mount(ok(["spaghetti"]));
    await type("tomatoes, spaghetti");
    await g.click("Suggest recipes");
    expect(note()).toBe("Your AI left out: tomatoes.");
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
