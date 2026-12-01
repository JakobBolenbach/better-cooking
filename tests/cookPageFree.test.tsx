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
const chips = () => [...g.root.querySelectorAll(".rz-da-chip span")].map((e) => e.textContent);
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
  it("sends nothing before the click, and the button waits for a text", async () => {
    const read = vi.fn<CookRead>();
    await mount(read);
    expect(g.button("Read with my AI").getAttribute("aria-disabled")).toBe("true");
    await type(sentence);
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
  });
  it("announces the result, and a click while it reads or without text does nothing", async () => {
    const read = vi.fn<CookRead>().mockResolvedValue({ ok: true, items: ["spaghetti", "ham"] });
    await mount(read);
    await g.click("Read with my AI");
    expect(read).not.toHaveBeenCalled();
    await type(sentence);
    await g.click("Read with my AI");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Your AI read 2 ingredients.");
  });
  it("shows an error when the request itself fails", async () => {
    await mount(() => Promise.reject(new Error("boom")));
    await type(sentence);
    await g.click("Read with my AI");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI could not be asked. Try again.");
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
