// @vitest-environment jsdom
// "What can I cook?" with free text (#249): a sentence is read into chips ("Understood: …") that can be removed, the
// results follow the chips, and with an own AI "Read with my AI" replaces them with its list, on a click only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CookPage, type CookRead } from "../src/ui/cookPage";
import { SETTLE_MS } from "../src/ui/cookAiRead";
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
    expect(read).toHaveBeenCalledWith(sentence, undefined);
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
  it("keeps saying that the reading is back to without AI while typing goes on, until something new happens", async () => {
    await mount(ok(["ham"]));
    await type(sentence);
    await g.click("Read with my AI");
    await type(`${sentence} and ham`);
    expect(note()).toContain("back to without AI");
    expect(g.root.querySelector(".rz-da-verstanden-name")?.textContent).toBe("Understood:");
    await type(`${sentence} and ham, eggs`);
    await type(`${sentence} and ham, eggs, butter`);
    expect(note()).toContain("back to without AI");
    await g.click("Read with my AI");
    expect(note()).not.toContain("back to without AI");
    await type("");
    expect(note()).toBe("");
  });
  it("is the main button when the own reading finds nothing or looks weak once the text rests, otherwise a quiet link", async () => {
    vi.useFakeTimers();
    try {
      await mount(ok(["ham"]));
      const settle = () => act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      await type("hmm what could i possibly cook tonight");
      await settle();
      expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
      await type("I still have some tomatoes, half a pack of spaghetti and cream");
      await settle();
      expect(g.button("Read with my AI").className).toBe("rz-link");
      await type("hmm i think there is possibly one tomato");
      await settle();
      expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
    } finally {
      vi.useRealTimers();
    }
  });
  it("does not jump between the two looks while typing, and is no main button for an empty field", async () => {
    vi.useFakeTimers();
    try {
      await mount(ok(["ham"]));
      expect(g.button("Read with my AI").className).toBe("rz-link");
      const words = "hmm what could i possibly cook";
      const looks = new Set<string>();
      for (let n = 1; n <= words.length; n++) {
        await type(words.slice(0, n));
        looks.add(g.button("Read with my AI").className);
      }
      expect([...looks]).toEqual(["rz-link"]);
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
      await type("");
      expect(g.button("Read with my AI").className).toBe("rz-link");
    } finally {
      vi.useRealTimers();
    }
  });
  it("stays a quiet link when typing goes on after a reading or after clearing the field", async () => {
    vi.useFakeTimers();
    try {
      await mount(ok(["ham"]));
      const weak = "hmm what could i possibly cook tonight";
      await type(weak);
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
      await act(async () => {
        g.button("Read with my AI").click();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(g.button("Read with my AI").className).toBe("rz-link");
      await type(`${weak}!`);
      expect(g.button("Read with my AI").className).toBe("rz-link");
      await type("");
      await type("h");
      expect(g.button("Read with my AI").className).toBe("rz-link");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps the form of the button while a request runs, also when the click comes before the text rested", async () => {
    vi.useFakeTimers();
    try {
      let answer: (r: { ok: true; items: string[] }) => void = () => {};
      await mount(() => new Promise((res) => (answer = res)));
      const weak = "hmm what could i possibly cook tonight";
      await type(weak);
      const btn = g.button("Read with my AI");
      btn.focus();
      await act(() => void vi.advanceTimersByTime(SETTLE_MS - 300));
      await act(async () => void btn.click());
      expect(btn.className).toBe("rz-link");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(g.root.querySelector(".rz-da-ki-zeile button, .rz-link")).toBe(btn);
      expect(btn.className).toBe("rz-link");
      expect(document.activeElement).toBe(btn);
      await act(async () => answer({ ok: true, items: ["ham"] }));
      expect(btn.className).toBe("rz-link");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(btn.className).toBe("rz-link");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps the main button's form while its request runs and when the text rested before the click", async () => {
    vi.useFakeTimers();
    try {
      let answer: (r: { ok: true; items: string[] }) => void = () => {};
      await mount(() => new Promise((res) => (answer = res)));
      await type("hmm what could i possibly cook tonight");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      const btn = g.button("Read with my AI");
      await act(async () => void btn.click());
      expect(btn.className).toContain("rz-knopf-haupt");
      await type("hmm what could i possibly cook tonight!");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(btn.className).toContain("rz-knopf-haupt");
      await act(async () => answer({ ok: true, items: ["ham"] }));
    } finally {
      vi.useRealTimers();
    }
  });
  it("judges the button again when the same text is typed again within the resting time", async () => {
    vi.useFakeTimers();
    try {
      await mount(ok(["ham"]));
      const weak = "hmm what could i possibly cook tonight";
      await type(weak);
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      await type("");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS - 300));
      await type(weak);
      expect(g.button("Read with my AI").className).toContain("rz-knopf-haupt");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps a quiet link and no note when the field was emptied during a request and typing starts at once", async () => {
    vi.useFakeTimers();
    try {
      let answer: (r: { ok: true; items: string[] }) => void = () => {};
      await mount(() => new Promise((res) => (answer = res)));
      await type("hmm what could i possibly cook tonight");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      await act(async () => void g.button("Read with my AI").click());
      await type("");
      await act(async () => answer({ ok: true, items: ["ham"] }));
      expect(note()).toBe("");
      await type("h");
      expect(g.button("Read with my AI").className).toBe("rz-link");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps one look when the answer comes late for a text that changed during a fast click's request", async () => {
    vi.useFakeTimers();
    try {
      let answer: (r: { ok: true; items: string[] }) => void = () => {};
      await mount(() => new Promise((res) => (answer = res)));
      await type("hmm what could i possibly cook tonight");
      const btn = g.button("Read with my AI");
      await act(async () => void btn.click());
      await type("I still have some tomatoes, half a pack of spaghetti and cream");
      await act(async () => {
        answer({ ok: true, items: ["ham"] });
        for (let n = 0; n < 5; n++) await Promise.resolve();
      });
      expect(note()).toContain("changed");
      expect(btn.className).toBe("rz-link");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(btn.className).toBe("rz-link");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps the link for a text the AI read when it is edited and restored within the resting time", async () => {
    vi.useFakeTimers();
    try {
      await mount(ok(["ham"]));
      const weak = "hmm what could i possibly cook tonight";
      await type(weak);
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      await act(async () => {
        g.button("Read with my AI").click();
        await Promise.resolve();
        await Promise.resolve();
      });
      await type(`${weak}!`);
      await type(weak);
      expect(g.button("Read with my AI").className).toBe("rz-link");
      await act(() => void vi.advanceTimersByTime(SETTLE_MS + 10));
      expect(g.button("Read with my AI").className).toBe("rz-link");
    } finally {
      vi.useRealTimers();
    }
  });
});
