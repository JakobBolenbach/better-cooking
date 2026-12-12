// @vitest-environment jsdom
// The choice of the own AI at an action (ADR 0022 decision 2): nothing with one AI, a list with several, a fixed line when only one
// fits; the choice counts at the click that starts the action ("What can I cook?", the translation).
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import { AiPicker } from "../src/ui/aiPicker";
import type { AiChoiceApi } from "../src/ui/aiPicker";
import { CookPage } from "../src/ui/cookPage";
import { TranslateModal } from "../src/ui/translateModal";
import { parseRecipe } from "../src/parse";
import type { RecipeView } from "../src/types";
import { useGuide } from "./setupHarness";

const g = useGuide();
const info = (id: string, o: Partial<AiInfo> = {}): AiInfo => ({
  id,
  label: `AI ${id}`,
  ready: true,
  vision: "yes",
  ...o,
});
const ID_A = "aaaaaaaa";
const ID_B = "bbbbbbbb";

/** A host in memory: the choice per kind is remembered like the plugin does on the device. */
function choiceHost(all: AiInfo[], def: string) {
  const kept: Partial<Record<AiKind, string>> = {};
  const choose = vi.fn((kind: AiKind, id: string) => void (kept[kind] = id));
  const api = (kind: AiKind): AiChoiceApi => ({
    read: () => pickFor(kind, all, def, kept[kind]),
    choose: (id) => choose(kind, id),
  });
  return { api, choose, kept };
}

const recipe = (n: number): RecipeView => ({
  ...parseRecipe(`Recipes/R${n}.md`, "---\ntyp: rezept\n---\n# R\n\n## Zutaten\n- 1 Ei\n\n## Schritte\n1. Kochen\n", 1),
  imageSrcs: [],
});
const picker = () => g.root.querySelector<HTMLSelectElement>(".rz-ki-wahl select");

describe("the picker", () => {
  const draw = async (pick: ReturnType<typeof pickFor> | undefined) =>
    act(() => render(h(AiPicker, { pick, choose: () => undefined, id: "x", name: "With which AI to read?" }), g.root));

  it("draws nothing with one AI or without a host", async () => {
    await draw(pickFor("cook", [info("main")], "main"));
    expect(g.root.querySelector(".rz-ki-wahl")).toBeNull();
    await draw(undefined);
    expect(g.root.querySelector(".rz-ki-wahl")).toBeNull();
  });

  it("is a labelled list with the default first and the chosen one selected", async () => {
    await draw(pickFor("cook", [info(ID_A), info(ID_B)], ID_B));
    expect(g.text()).toContain("with:");
    expect(picker()!.getAttribute("aria-label")).toBe("With which AI to read?");
    expect([...picker()!.options].map((o) => o.textContent)).toEqual([`AI ${ID_B}`, `AI ${ID_A}`]);
    expect(picker()!.value).toBe(ID_B);
  });

  it("is a fixed line with the reason when only one AI fits", async () => {
    await draw(pickFor("translate", [info(ID_A, { ready: false }), info(ID_B)], ID_A));
    expect(picker()).toBeNull();
    expect(g.root.querySelector(".rz-ki-wahl-fest")?.textContent).toBe(`AI ${ID_B}`);
    expect(g.text()).toContain(`Your default AI AI ${ID_A} is not ready on this device.`);
  });

  it("marks a model that may not take pictures as not sure", async () => {
    await draw(pickFor("receipt", [info(ID_A), info(ID_B, { vision: "unknown" })], ID_A));
    expect([...picker()!.options].map((o) => o.textContent)).toEqual([`AI ${ID_A}`, `AI ${ID_B} (not sure)`]);
  });
});

describe("What can I cook?", () => {
  const mount = async (host: ReturnType<typeof choiceHost>) => {
    const read = vi.fn(async () => ({ ok: true as const, items: ["egg"] }));
    const suggest = vi.fn(async () => ({ ok: true as const, ideas: [] }));
    const save = vi.fn(async () => ({ ok: true, path: "Recipes/N.md" }));
    const p = {
      recipes: [],
      onRecipe: vi.fn(),
      onShop: vi.fn(),
      onBack: vi.fn(),
      read,
      ideas: { suggest, save },
      aiChoice: host.api("cook"),
    };
    await act(() => render(h(CookPage, p), g.root));
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    await act(() => {
      box.value = "an egg";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return { read, suggest };
  };
  const pick = (id: string) =>
    act(() => {
      const s = picker()!;
      s.value = id;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });

  it("shows no picker with one AI and sends no id of its own choosing", async () => {
    const { read } = await mount(choiceHost([info("main")], "main"));
    expect(picker()).toBeNull();
    await g.click("Read with my AI");
    expect(read).toHaveBeenCalledWith("an egg", "main");
  });

  it("starts nothing when the choice changes, and sends the chosen AI with the click", async () => {
    const host = choiceHost([info(ID_A), info(ID_B)], ID_A);
    const { read, suggest } = await mount(host);
    await pick(ID_B);
    expect(host.choose).toHaveBeenCalledWith("cook", ID_B);
    expect(read).not.toHaveBeenCalled();
    expect(suggest).not.toHaveBeenCalled();
    await g.click("Read with my AI");
    expect(read).toHaveBeenCalledWith("an egg", ID_B);
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenCalledWith(["egg"], [], ID_B);
  });

  it("has exactly one picker on the page, beside Read with my AI, for both actions", async () => {
    await mount(choiceHost([info(ID_A), info(ID_B)], ID_A));
    expect(g.root.querySelectorAll(".rz-ki-wahl")).toHaveLength(1);
    expect(g.root.querySelectorAll("select")).toHaveLength(1);
    expect(g.root.querySelector(".rz-da-ki .rz-ki-wahl")).not.toBeNull();
    expect(g.root.querySelector(".rz-da-ideen .rz-ki-wahl")).toBeNull();
    await pick(ID_B);
    expect(picker()!.value).toBe(ID_B);
    // The ideas sentence below names the chosen AI.
    expect(g.root.querySelector(".rz-da-ideen")!.textContent).toContain(`to AI ${ID_B}, when you click`);
  });

  it("shows the one picker in the ideas section when the page has no Read with my AI", async () => {
    const host = choiceHost([info(ID_A), info(ID_B)], ID_A);
    const suggest = vi.fn(async () => ({ ok: true as const, ideas: [] }));
    await act(() =>
      render(
        h(CookPage, {
          recipes: [],
          onRecipe: vi.fn(),
          onShop: vi.fn(),
          onBack: vi.fn(),
          ideas: { suggest, save: vi.fn() },
          aiChoice: host.api("cook"),
        }),
        g.root,
      ),
    );
    expect(g.root.querySelectorAll("select")).toHaveLength(1);
    expect(g.root.querySelector(".rz-da-ideen select")).not.toBeNull();
    expect(g.root.querySelector(".rz-da-ideen select")!.getAttribute("aria-label")).toBe("With which AI to suggest?");
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    await act(() => {
      box.value = "an egg";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await g.click("Suggest recipes");
    expect(suggest).toHaveBeenCalledWith(["egg"], [], ID_A);
  });
});

describe("a choice changed in another open view", () => {
  it("is drawn again at the click and nothing is sent until the shown choice is the one that counts", async () => {
    const host = choiceHost([info(ID_A), info(ID_B)], ID_A);
    const read = vi.fn(async () => ({ ok: true as const, items: ["egg"] }));
    await act(() =>
      render(
        h(CookPage, {
          recipes: [],
          onRecipe: vi.fn(),
          onShop: vi.fn(),
          onBack: vi.fn(),
          read,
          aiChoice: host.api("cook"),
        }),
        g.root,
      ),
    );
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    await act(() => {
      box.value = "an egg";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    host.kept.cook = ID_B;
    expect(picker()!.value).toBe(ID_A);
    await g.click("Read with my AI");
    expect(read).not.toHaveBeenCalled();
    expect(picker()!.value).toBe(ID_B);
    await g.click("Read with my AI");
    expect(read).toHaveBeenCalledWith("an egg", ID_B);
  });
});

describe("ideas and a choice changed in another open view", () => {
  it("draws again at the first click of Suggest recipes and More suggestions and of Save as recipe, then sends the new AI", async () => {
    const host = choiceHost([info(ID_A), info(ID_B)], ID_A);
    const idea = { title: "One", description: "d", uses: ["egg"], missing: [] };
    const suggest = vi.fn(async () => ({ ok: true as const, ideas: [idea] }));
    const save = vi.fn(async () => ({ ok: true, path: "Recipes/N.md" }));
    await act(() =>
      render(
        h(CookPage, {
          recipes: [],
          onRecipe: vi.fn(),
          onShop: vi.fn(),
          onBack: vi.fn(),
          read: vi.fn(async () => ({ ok: true as const, items: ["egg"] })),
          ideas: { suggest, save },
          aiChoice: host.api("cook"),
        }),
        g.root,
      ),
    );
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    await act(() => {
      box.value = "an egg";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const note = () => g.root.querySelector("#rz-da-ideen-hinweis")!.textContent;
    expect(note()).toContain(`to AI ${ID_A},`);
    // The first click only draws again (nothing sent, the new AI shown and named); the second one sends it.
    const staleThenSend = async (button: string, kept: string) => {
      host.kept.cook = kept;
      const before = suggest.mock.calls.length + save.mock.calls.length;
      await g.click(button);
      expect(suggest.mock.calls.length + save.mock.calls.length).toBe(before);
      expect(picker()!.value).toBe(kept);
      expect(note()).toContain(`to AI ${kept},`);
      await g.click(button);
    };
    await staleThenSend("Suggest recipes", ID_B);
    expect(suggest).toHaveBeenLastCalledWith(["egg"], [], ID_B);
    await staleThenSend("More suggestions", ID_A);
    expect(suggest).toHaveBeenLastCalledWith(["egg"], ["One"], ID_A);
    await staleThenSend("Save as recipe", ID_B);
    expect(save).toHaveBeenCalledWith(idea, ID_B);
  });
});

describe("the cost question of pictures and the choice", () => {
  it("goes when another AI is chosen, and the answer is for the AI chosen then", async () => {
    const host = choiceHost([info(ID_A), info(ID_B)], ID_A);
    const picture = { question: vi.fn(() => ({ min: 1, max: 4 })), answer: vi.fn(async () => undefined) };
    const idea = { title: "One", description: "d", uses: ["egg"], missing: [] };
    const ideas = {
      suggest: vi.fn(async () => ({ ok: true as const, ideas: [idea] })),
      save: vi.fn(async () => ({ ok: true, path: "Recipes/N.md" })),
      picture,
    };
    await act(() =>
      render(
        h(CookPage, {
          recipes: [],
          onRecipe: vi.fn(),
          onShop: vi.fn(),
          onBack: vi.fn(),
          ideas,
          aiChoice: host.api("cook"),
        }),
        g.root,
      ),
    );
    const box = g.root.querySelector<HTMLTextAreaElement>(".rz-da-feld textarea")!;
    await act(() => {
      box.value = "an egg";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await g.click("Suggest recipes");
    await g.click("Save as recipe");
    expect(g.root.querySelector(".rz-da-frage")).not.toBeNull();
    await act(() => {
      const s = g.root.querySelector<HTMLSelectElement>(".rz-ideen select, .rz-da-ideen select")!;
      s.value = ID_B;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(g.root.querySelector(".rz-da-frage")).toBeNull();
    expect(picture.answer).not.toHaveBeenCalled();
    await g.click("Save as recipe");
    await g.click("Yes, make pictures");
    expect(picture.answer).toHaveBeenCalledWith(true, ID_B);
    expect(ideas.save).toHaveBeenCalledWith(idea, ID_B);
  });
});

describe("the translation", () => {
  it("translates with the AI chosen in the dialog", async () => {
    const host = choiceHost([info(ID_A), info(ID_B)], ID_A);
    const onTranslate = vi.fn(async () => ({ ok: true }));
    await act(() =>
      render(
        h(TranslateModal, { r: recipe(1), onTranslate, aiChoice: host.api("translate"), onCloseView: vi.fn() }),
        g.root,
      ),
    );
    const s = g.root.querySelector<HTMLSelectElement>(".rz-ki-wahl select")!;
    await act(() => {
      s.value = ID_B;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const field = g.root.querySelector<HTMLInputElement>('input[type="text"]')!;
    await act(() => {
      field.value = "Deutsch";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onTranslate).not.toHaveBeenCalled();
    await g.click("Translate");
    expect(onTranslate).toHaveBeenCalledWith("Deutsch", ID_B);
  });
});
