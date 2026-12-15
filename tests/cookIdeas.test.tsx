// @vitest-environment jsdom
// "Suggest recipes" on "What can I cook?" (#249, #593): only with an own AI, only on a click, one request with the text,
// three ideas at a time with what is used and what is missing, "More suggestions" names the titles given, "Save as recipe" opens the
// new note, errors read like those of the other AI features and results are announced.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CookPage } from "../src/ui/cookPage";
import type { CookIdeasApi } from "../src/ui/cookIdeas";
import type { Idea } from "../src/suggestAi";
import { setLanguage } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import type { RecipeView } from "../src/types";
import { useGuide } from "./setupHarness";

const g = useGuide();
const idea = (title: string): Idea => ({
  title,
  description: `${title}, quick.`,
  uses: ["cream"],
  missing: ["basil", "salt"],
});
type Suggested = Awaited<ReturnType<CookIdeasApi["suggest"]>>;

const withCream: RecipeView = {
  ...parseRecipe(
    "Recipes/Cream.md",
    "---\ntyp: rezept\n---\n# Cream soup\n\n## Zutaten\n- 200 ml cream\n- 1 onion\n\n## Schritte\n1. Cook\n",
    1,
  ),
  imageSrcs: [],
};
const mount = async (api?: Partial<CookIdeasApi>, recipes: RecipeView[] = []) => {
  const full: CookIdeasApi = {
    suggest: vi.fn<CookIdeasApi["suggest"]>(async () => ({
      ok: true,
      items: ["cream"],
      ideas: [idea("One"), idea("Two"), idea("Three")],
    })),
    save: vi.fn(async () => ({ ok: true, path: "Recipes/New.md" })),
    ...api,
  };
  const p = { recipes, onRecipe: vi.fn(), onShop: vi.fn(), onBack: vi.fn(), ideas: api ? full : undefined };
  await act(() => render(h(CookPage, p), g.root));
  return { p, full };
};
const type = (text: string) =>
  act(() => {
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    box.value = text;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const titles = () => [...g.root.querySelectorAll(".rz-da-idee strong")].map((e) => e.textContent);

describe("ideas from your AI", () => {
  it("is not there without an own AI", async () => {
    await mount();
    await type("cream");
    expect(g.root.querySelector(".rz-da-ideen")).toBeNull();
    expect(g.root.querySelector(".rz-da-ki")).toBeNull();
    expect(g.text()).not.toContain("Suggest recipes");
  });
  it("asks nothing before the click, and waits for a text", async () => {
    const { full } = await mount({});
    expect(g.root.querySelector(".rz-da-ideen")).toBeNull();
    await g.click("Suggest recipes");
    expect(g.text()).toContain("Write down what you have first, then your AI can suggest recipes.");
    await type("cream and spaghetti");
    expect(full.suggest).not.toHaveBeenCalled();
    expect(g.text()).toContain("Sends your text to the AI you set up, when you click.");
  });
  it("is the only AI button: there is no separate reading", async () => {
    await mount({});
    await type("cream");
    expect(g.text()).not.toContain("Read with my AI");
    expect(g.root.querySelectorAll(".rz-da-ki button")).toHaveLength(1);
  });
  it("sends the text itself, as it is, and shows the ideas with what is used and missing", async () => {
    const { full } = await mount({});
    await type("I have some cream and spaghetti");
    await g.click("Suggest recipes");
    expect(full.suggest).toHaveBeenCalledWith("I have some cream and spaghetti", [], undefined);
    expect(titles()).toEqual(["One", "Two", "Three"]);
    const card = g.root.querySelector(".rz-da-idee")!.textContent;
    expect(card).toContain("One, quick.");
    expect(card).toContain("Uses: cream");
    expect(card).toContain("Missing: basil");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Your AI suggested 3 ideas.");
  });
  it("checks the cards against the AI's own ingredient list: a name only the AI read is used, not missing", async () => {
    await mount({ suggest: async () => ({ ok: true, items: ["tomatoes", "cream"], ideas: [idea("One")] }) });
    await type("I have some tomatoes and something creamy");
    await g.click("Suggest recipes");
    const card = g.root.querySelector(".rz-da-idee")!.textContent;
    expect(card).toContain("Uses: cream");
    expect(card).toContain("Missing: basil");
    expect(card).not.toContain("Missing: cream");
    expect(g.root.querySelector(".rz-da-chips")).toBeNull();
  });
  it("checks the cards against the reading of the text once the text has changed since the answer", async () => {
    await mount({ suggest: async () => ({ ok: true, items: ["tomatoes", "cream"], ideas: [idea("One")] }) });
    await type("I have some tomatoes and something creamy");
    await g.click("Suggest recipes");
    expect(g.root.querySelector(".rz-da-idee")!.textContent).toContain("Uses: cream");
    await type("I have some tomatoes");
    expect(g.root.querySelector(".rz-da-idee")!.textContent).toMatch(/Missing: (cream, basil|basil, cream)/);
    expect(g.root.querySelector(".rz-da-idee")!.textContent).toContain("Uses nothing of what you wrote");
  });
  it("More suggestions adds its ingredients to the first: the cards of the first answer do not change", async () => {
    const suggest = vi
      .fn<CookIdeasApi["suggest"]>()
      .mockResolvedValueOnce({ ok: true, items: ["tomatoes", "cream"], ideas: [idea("One")] })
      .mockResolvedValueOnce({ ok: true, items: ["tomatoes", "basil"], ideas: [idea("Two")] });
    await mount({ suggest });
    await type("I have some tomatoes and something creamy");
    await g.click("Suggest recipes");
    await g.click("More suggestions");
    const cards = [...g.root.querySelectorAll(".rz-da-idee")].map((e) => e.textContent);
    expect(cards[0]).toContain("Uses: cream, basil");
    expect(cards[1]).toContain("Uses: cream, basil");
  });
  it("asks for more with the titles given and adds them below", async () => {
    const suggest = vi
      .fn<CookIdeasApi["suggest"]>()
      .mockResolvedValueOnce({ ok: true, items: ["cream"], ideas: [idea("One"), idea("Two")] })
      .mockResolvedValueOnce({ ok: true, items: ["cream"], ideas: [idea("Three")] });
    await mount({ suggest });
    await type("cream");
    await g.click("Suggest recipes");
    await g.click("More suggestions");
    expect(suggest).toHaveBeenLastCalledWith("cream", ["One", "Two"], undefined);
    expect(titles()).toEqual(["One", "Two", "Three"]);
  });
  it("shows an error and keeps the ideas", async () => {
    const suggest = vi
      .fn<CookIdeasApi["suggest"]>()
      .mockResolvedValueOnce({ ok: true, items: ["cream"], ideas: [idea("One")] })
      .mockResolvedValueOnce({ ok: false, message: "The AI refused the key." });
    await mount({ suggest });
    await type("cream");
    await g.click("Suggest recipes");
    await g.click("More suggestions");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI refused the key.");
    expect(titles()).toEqual(["One"]);
  });
  it("does not ask twice while it waits", async () => {
    let done: (r: Suggested) => void = () => undefined;
    const suggest = vi.fn<CookIdeasApi["suggest"]>(() => new Promise((r) => (done = r)));
    await mount({ suggest });
    await type("cream");
    await g.click("Suggest recipes");
    expect(g.button("AI is thinking …").getAttribute("aria-disabled")).toBe("true");
    await g.click("AI is thinking …");
    expect(suggest).toHaveBeenCalledTimes(1);
    await act(async () => done({ ok: true, items: ["cream"], ideas: [idea("One")] }));
  });
  it("describes the save buttons by their own line, not by the sentence about the text", async () => {
    await mount({});
    await type("cream");
    await g.click("Suggest recipes");
    const button = g.root.querySelector(".rz-da-idee button")!;
    const ids = button.getAttribute("aria-describedby")!.split(" ");
    expect(ids).toContain("rz-da-ideen-hinweis");
    expect(ids).not.toContain("rz-da-ki-hinweis");
    expect(g.root.querySelector("#rz-da-ideen-hinweis")?.textContent).toBe(
      "“Save as recipe”: Your AI writes the recipe.",
    );
  });
  it("saves an idea as a recipe and opens the new note", async () => {
    const { p, full } = await mount({});
    await type("cream");
    await g.click("Suggest recipes");
    await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[1].click());
    await act(() => Promise.resolve());
    expect(full.save).toHaveBeenCalledWith(idea("Two"), undefined);
    expect(p.onRecipe).toHaveBeenCalledWith("Recipes/New.md");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("“Two” is saved as a recipe.");
  });
  it("shows the error of a failed save and stays", async () => {
    const { p } = await mount({ save: async () => ({ ok: false, message: "The AI refused the key." }) });
    await type("cream");
    await g.click("Suggest recipes");
    await g.click("Save as recipe");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toBe("The AI refused the key.");
    expect(p.onRecipe).not.toHaveBeenCalled();
  });
  it("keeps the ideas when the text changes, and drops an answer that was asked for another text", async () => {
    let done: (r: Suggested) => void = () => undefined;
    const suggest = vi
      .fn<CookIdeasApi["suggest"]>()
      .mockResolvedValueOnce({ ok: true, items: ["cream"], ideas: [idea("One")] })
      .mockImplementationOnce(() => new Promise((r) => (done = r)));
    await mount({ suggest });
    await type("cream");
    await g.click("Suggest recipes");
    expect(titles()).toEqual(["One"]);
    await type("cream, eggs");
    expect(titles()).toEqual(["One"]);
    expect(g.button("Suggest recipes")).toBeDefined();
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenLastCalledWith("cream, eggs", [], undefined);
    await type("cream, eggs, ham");
    await act(async () => done({ ok: true, items: ["cream"], ideas: [idea("Late")] }));
    expect(titles()).toEqual(["One"]);
    expect(g.root.querySelector(".rz-sr")?.textContent).not.toContain("3 ideas");
  });
  it("says 1 idea in the singular", async () => {
    await mount({ suggest: async () => ({ ok: true, items: ["cream"], ideas: [idea("One")] }) });
    await type("cream");
    await g.click("Suggest recipes");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Your AI suggested 1 idea.");
  });
  it("does nothing with an answer that comes after the page was left", async () => {
    let done: (r: Suggested) => void = () => undefined;
    const suggest = vi.fn<CookIdeasApi["suggest"]>(() => new Promise((r) => (done = r)));
    const { p } = await mount({ suggest });
    await type("cream");
    await g.click("Suggest recipes");
    await act(() => render(null, g.root));
    await act(async () => done({ ok: true, items: ["cream"], ideas: [idea("One")] }));
    expect(p.onRecipe).not.toHaveBeenCalled();
    expect(g.root.textContent).toBe("");
  });
  it("does not open the note when the page was left while it was saved", async () => {
    let done: (r: { ok: boolean; path?: string }) => void = () => undefined;
    const save = vi.fn<CookIdeasApi["save"]>(() => new Promise((r) => (done = r)));
    const { p } = await mount({ save });
    await type("cream");
    await g.click("Suggest recipes");
    await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
    await act(() => render(null, g.root));
    await act(async () => done({ ok: true, path: "Recipes/New.md" }));
    expect(p.onRecipe).not.toHaveBeenCalled();
  });
  it("saves once for a double click", async () => {
    let done: (r: { ok: boolean; path?: string }) => void = () => undefined;
    const save = vi.fn<CookIdeasApi["save"]>(() => new Promise((r) => (done = r)));
    await mount({ save });
    await type("cream");
    await g.click("Suggest recipes");
    const buttons = g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button");
    await act(() => {
      buttons[0].click();
      buttons[1].click();
      buttons[0].click();
    });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => done({ ok: true, path: "Recipes/New.md" }));
  });
  it("has a sentence and a link in the AI part that take the focus to the section", async () => {
    await mount({}, [withCream]);
    await type("cream");
    expect(g.root.querySelector(".rz-da-sprung")).toBeNull();
    expect(g.root.querySelector(".rz-da-ideen-hinweis")).toBeNull();
    await g.click("Suggest recipes");
    const jump = g.root.querySelector<HTMLButtonElement>(".rz-da-sprung")!;
    expect(jump.textContent).toBe("Go to the ideas");
    expect(jump.closest("[role=status]")).toBeNull();
    const below = jump.previousElementSibling as HTMLElement;
    expect(below.textContent).toBe("3 ideas from your AI are below your recipes.");
    expect(below.closest("[role=status]")).toBeNull();
    // The link belongs to the AI part: it comes before the count of the own recipes, not right after it.
    expect(jump.parentElement!.previousElementSibling).not.toBe(g.root.querySelector(".rz-da-zahl"));
    expect(
      jump.compareDocumentPosition(g.root.querySelector(".rz-da-zahl")!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await act(() => jump.click());
    expect(document.activeElement?.id).toBe("rz-da-ideen-titel");
  });
  it("names one idea in the singular and counts the whole stock after more suggestions", async () => {
    const suggest = vi
      .fn<CookIdeasApi["suggest"]>()
      .mockResolvedValueOnce({ ok: true, items: ["cream"], ideas: [idea("One")] })
      .mockResolvedValueOnce({ ok: true, items: ["cream"], ideas: [idea("Two"), idea("Three")] });
    await mount({ suggest }, [withCream]);
    await type("cream");
    await g.click("Suggest recipes");
    const sentence = () => g.root.querySelector(".rz-da-ideen-hinweis span")!.textContent;
    expect(sentence()).toBe("One idea from your AI is below your recipes.");
    await g.click("More suggestions");
    expect(sentence()).toBe("3 ideas from your AI are below your recipes.");
  });
  it("keeps the sentence and the link while the text changed and the ideas still stand", async () => {
    await mount({}, [withCream]);
    await type("cream");
    await g.click("Suggest recipes");
    await type("cream and onion");
    expect(g.root.querySelector(".rz-da-ideen-hinweis span")!.textContent).toBe(
      "3 ideas from your AI are below your recipes.",
    );
    expect(g.root.querySelector(".rz-da-sprung")).not.toBeNull();
    await type("");
    expect(g.root.querySelector(".rz-da-ideen-hinweis")).toBeNull();
  });
  it("has no link when no recipe fits, as it would only repeat the heading right below", async () => {
    await mount({ suggest: async () => ({ ok: true, items: ["zzzz"], ideas: [idea("One")] }) }, [withCream]);
    await type("zzzz");
    await g.click("Suggest recipes");
    expect(g.root.querySelector(".rz-da-liste .rz-da-karte:not(.rz-da-idee)")).toBeNull();
    expect(g.root.querySelector(".rz-da-sprung")).toBeNull();
    expect(g.root.querySelector(".rz-da-ideen-hinweis")).toBeNull();
    expect(g.root.querySelector("#rz-da-ideen-titel")).not.toBeNull();
  });
  describe("the question about the cost of pictures (ADR 0013)", () => {
    const picture = (due: boolean) => {
      let asked = due;
      return {
        question: vi.fn(() => (asked ? { min: 1, max: 4 } : undefined)),
        answer: vi.fn(async () => {
          asked = false;
        }),
      };
    };
    const open = async (api: Partial<CookIdeasApi>) => {
      const m = await mount(api);
      await type("cream");
      await g.click("Suggest recipes");
      return m;
    };
    it("asks before the first save, names the price and saves nothing until it is answered", async () => {
      const pic = picture(true);
      const { full } = await open({ picture: pic });
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
      expect(g.root.querySelector(".rz-da-frage")?.textContent).toContain("about 1 to 4 cents");
      expect(full.save).not.toHaveBeenCalled();
      expect(pic.answer).not.toHaveBeenCalled();
    });
    it("names the price in German in a German interface, from the numbers of the preset", async () => {
      const { full } = await open({ picture: picture(true) });
      setLanguage("de");
      try {
        await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
        const text = g.root.querySelector(".rz-da-frage")?.textContent ?? "";
        expect(text).toContain("etwa 1 bis 4 Cent pro Bild");
        expect(text).not.toContain(" to ");
        expect(full.save).not.toHaveBeenCalled();
      } finally {
        setLanguage("en");
      }
    });
    it("remembers yes and saves; later saves do not ask again", async () => {
      const pic = picture(true);
      const { full } = await open({ picture: pic });
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-frage button")[0].click());
      await act(async () => undefined);
      expect(pic.answer).toHaveBeenCalledWith(true, undefined);
      expect(full.save).toHaveBeenCalledTimes(1);
      expect(g.root.querySelector(".rz-da-frage")).toBeNull();
    });
    it("remembers no and still saves the recipe", async () => {
      const pic = picture(true);
      const { full } = await open({ picture: pic });
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-frage button")[1].click());
      await act(async () => undefined);
      expect(pic.answer).toHaveBeenCalledWith(false, undefined);
      expect(full.save).toHaveBeenCalledTimes(1);
    });
    it("a provider change while the question stands: the new price is shown and the answer is not taken yet", async () => {
      let range = { min: 1, max: 4 };
      const pic = { question: vi.fn(() => range), answer: vi.fn(async () => undefined) };
      const { full } = await open({ picture: pic });
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
      range = { min: 4, max: 19 };
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-frage button")[0].click());
      expect(g.root.querySelector(".rz-da-frage")?.textContent).toContain("about 4 to 19 cents");
      // Told to screen readers too: the new price is announced, and the group is described by the paragraph with the price.
      expect(g.text()).toContain("The price has changed, about 4 to 19 cents per picture.");
      const group = g.root.querySelector(".rz-da-frage")!;
      expect(g.root.querySelector(`#${group.getAttribute("aria-describedby")}`)?.textContent).toContain(
        "4 to 19 cents",
      );
      expect(pic.answer).not.toHaveBeenCalled();
      expect(full.save).not.toHaveBeenCalled();
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-frage button")[0].click());
      await act(async () => undefined);
      expect(pic.answer).toHaveBeenCalledWith(true, undefined);
      expect(full.save).toHaveBeenCalledTimes(1);
    });
    it("a provider that cannot make pictures any more: no answer is stored, the recipe is saved", async () => {
      let due: { min: number; max: number } | undefined = { min: 1, max: 4 };
      const pic = { question: vi.fn(() => due), answer: vi.fn(async () => undefined) };
      const { full } = await open({ picture: pic });
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
      due = undefined;
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-frage button")[0].click());
      await act(async () => undefined);
      expect(pic.answer).not.toHaveBeenCalled();
      expect(full.save).toHaveBeenCalledTimes(1);
    });
    it("does not ask when the question is not due", async () => {
      const { full } = await open({ picture: picture(false) });
      await act(() => g.root.querySelectorAll<HTMLButtonElement>(".rz-da-idee button")[0].click());
      expect(g.root.querySelector(".rz-da-frage")).toBeNull();
      expect(full.save).toHaveBeenCalledTimes(1);
    });
  });
});
