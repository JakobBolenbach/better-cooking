// @vitest-environment jsdom
// "What can I cook?" with free text (#249): a sentence is read into chips ("Understood: …") that can be removed, the
// results follow the chips, and with an own AI "Read with my AI" replaces them with its list, on a click only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CookPage, type CookRead } from "../src/ui/cookPage";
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

const mount = async (read?: CookRead) => {
  const p = { recipes: [pasta, cream], onRecipe: vi.fn(), onShop: vi.fn(), onBack: vi.fn(), read };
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

describe("read with my AI", () => {
  it("has no button without an own AI", async () => {
    await mount();
    await type(sentence);
    expect(g.button("Read with my AI")).toBeUndefined();
  });
  it("sends nothing before the click, and a click on an empty field says so visibly", async () => {
    const read = vi.fn<CookRead>();
    await mount(read);
    await g.click("Read with my AI");
    expect(read).not.toHaveBeenCalled();
    expect(note()).toBe("Write down what you have first, then your AI can read it.");
    expect(g.root.querySelector(".rz-ki-ergebnis, .rz-sr")?.textContent ?? "").toBe("");
    await type(sentence);
    expect(note()).toBe("");
    expect(read).not.toHaveBeenCalled();
    expect(g.text()).toContain("Sends the text to the AI you set up, when you click.");
  });
  it("replaces the chips with the AI's list; a chip can be removed", async () => {
    const read = vi.fn<CookRead>().mockResolvedValue({ ok: true, items: ["spaghetti", "ham"] });
    await mount(read);
    await type(sentence);
    await g.click("Read with my AI");
    expect(read).toHaveBeenCalledWith(sentence);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
    expect(chips()).toEqual(["spaghetti", "ham"]);
    expect(titles()).toEqual(["Cream pasta", "Tomato pasta"]);
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label="Remove ham"]')!.click());
    expect(chips()).toEqual(["spaghetti"]);
  });
  it("shows an error like the other AI features and keeps the reading of the text", async () => {
    const read = vi.fn<CookRead>().mockResolvedValue({ ok: false, message: "The AI refused the key." });
    await mount(read);
    await type(sentence);
    await g.click("Read with my AI");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI refused the key.");
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream"]);
    await type(`${sentence}, ham`);
    expect(g.root.querySelector('[role="alert"]')).toBeNull();
  });
  it("goes back to the reading of the text when the text changes", async () => {
    const read = vi.fn<CookRead>().mockResolvedValue({ ok: true, items: ["ham"] });
    await mount(read);
    await type(sentence);
    await g.click("Read with my AI");
    await type(`${sentence} and ham`);
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream", "ham"]);
  });
  it("drops an answer for a text that was changed while the AI was reading", async () => {
    let answer: (r: Awaited<ReturnType<CookRead>>) => void = () => undefined;
    const read: CookRead = () => new Promise((resolve) => (answer = resolve));
    await mount(read);
    await type(sentence);
    await g.click("Read with my AI");
    expect(g.button("AI is reading …").getAttribute("aria-disabled")).toBe("true");
    await type("eggs");
    await act(async () => {
      answer({ ok: true, items: ["ham"] });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(chips()).toEqual(["eggs"]);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
    expect(note()).toContain("The text changed while your AI was reading");
  });
  it("announces the result, and a click while it reads or without text does nothing", async () => {
    const read = vi.fn<CookRead>().mockResolvedValue({ ok: true, items: ["spaghetti", "ham"] });
    await mount(read);
    await g.click("Read with my AI");
    expect(read).not.toHaveBeenCalled();
    await type(sentence);
    await g.click("Read with my AI");
    expect(note()).toBe("Your AI found 1 more ingredient: ham. It left out: tomatoes, cream.");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("");
  });
  it("shows an error when the request itself fails", async () => {
    await mount(() => Promise.reject(new Error("boom")));
    await type(sentence);
    await g.click("Read with my AI");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI could not be asked. Try again.");
  });
});

describe("the visible result of the AI (#264)", () => {
  const ok = (items: string[]) => vi.fn<CookRead>().mockResolvedValue({ ok: true, items });
  it("says what the AI added, in a line the user sees, and marks the added chips", async () => {
    await mount(ok(["tomatoes", "spaghetti", "cream", "ham", "Eggs"]));
    await type(sentence);
    await g.click("Read with my AI");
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
    await g.click("Read with my AI");
    expect(note()).toBe("Your AI reads the same as the plugin.");
    expect(g.root.querySelector(".rz-da-chip-ki")).toBeNull();
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
  });
  it("names what the AI left out when it adds nothing", async () => {
    await mount(ok(["spaghetti"]));
    await type("tomatoes, spaghetti");
    await g.click("Read with my AI");
    expect(note()).toBe("Your AI found no more ingredients and left out: tomatoes.");
  });
  it("keeps the AI's reading when an input event leaves the text as it is", async () => {
    await mount(ok(["spaghetti", "ham"]));
    await type(sentence);
    await g.click("Read with my AI");
    await type(sentence);
    expect(chips()).toEqual(["spaghetti", "ham"]);
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Read by your AI:");
    expect(note()).toContain("more ingredient");
  });
  it("says visibly that the reading is back to without AI when the text really changes", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Read with my AI");
    await type(`${sentence} and ham`);
    expect(note()).toContain("back to without AI");
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
    await type(`${sentence} and ham, eggs`);
    expect(note()).toBe("");
  });
  it("is the main button when the own reading finds nothing or looks weak, otherwise a quiet link", async () => {
    await mount(ok(["ham"]));
    await type("hmm what could i possibly cook tonight");
    expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
    await type("I still have some tomatoes, half a pack of spaghetti and cream");
    expect(g.button("Read with my AI").className).toBe("rz-link");
    expect(g.button("Read with my AI").className).not.toContain("rz-knopf");
    await type("hmm i think there is possibly one tomato");
    expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
  });
});

describe("chips", () => {
  const cross = (name: string) => g.root.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name}"]`)!;
  it("moves the focus to the cross of the next chip, and to the field after the last one", async () => {
    await mount();
    await type(sentence);
    await act(() => cross("spaghetti").click());
    expect(document.activeElement).toBe(cross("cream"));
    await act(() => cross("cream").click());
    expect(document.activeElement).toBe(g.root.querySelector(".rz-da-feld textarea"));
  });
  it("forgets a removed chip once its word is no longer in the text", async () => {
    await mount();
    await type(sentence);
    await act(() => cross("cream").click());
    await type("I still have some tomatoes and spaghetti");
    await type(sentence);
    expect(chips()).toEqual(["tomatoes", "spaghetti", "cream"]);
  });
  it("keeps a removed chip away while the text still has the word", async () => {
    await mount();
    await type(sentence);
    await act(() => cross("cream").click());
    await type(`${sentence} and ham`);
    expect(chips()).toEqual(["tomatoes", "spaghetti", "ham"]);
  });
  it("names the list by the label", async () => {
    await mount();
    await type(sentence);
    const list = g.root.querySelector(".rz-da-chips")!;
    expect(g.root.querySelector(`#${list.getAttribute("aria-labelledby")}`)?.textContent).toBe("Understood:");
  });
});
