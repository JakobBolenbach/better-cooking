// @vitest-environment jsdom
// The choice of the own AI at the import actions (ADR 0022 decision 2, kind `import`): beside the button of the import
// where the own AI reads, at "Read with own AI" of "Fetch again" and at the feedback; the choice counts at the click.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import type { AiChoiceApi } from "../src/ui/aiPicker";
import { ImportModal } from "../src/ui/jobs";
import { RefetchModal } from "../src/ui/refetchModal";
import { FeedbackModal } from "../src/ui/feedbackModal";
import type { FeedbackApi } from "../src/ui/feedbackPanel";
import type { RecipeView } from "../src/types";
import { useGuide } from "./setupHarness";

const g = useGuide();
const ID_A = "aaaaaaaa";
const ID_B = "bbbbbbbb";
const info = (id: string, o: Partial<AiInfo> = {}): AiInfo => ({
  id,
  label: `AI ${id}`,
  ready: true,
  vision: "yes",
  ...o,
});

function choiceHost(all: AiInfo[], def: string) {
  const kept: Partial<Record<AiKind, string>> = {};
  const api = (kind: AiKind): AiChoiceApi => ({
    read: () => pickFor(kind, all, def, kept[kind]),
    choose: (id) => void (kept[kind] = id),
  });
  return { api, kept };
}
const two = () => choiceHost([info(ID_A), info(ID_B)], ID_A);
const select = () => g.root.querySelector<HTMLSelectElement>(".rz-ki-wahl select");
const choose = (id: string) =>
  act(() => {
    const s = select()!;
    s.value = id;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
const type = (el: HTMLTextAreaElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("the import dialog", () => {
  const open = async (
    host: ReturnType<typeof choiceHost> | undefined,
    o: { processor?: "ai" | "claude" | null; route?: () => unknown; input?: string } = {},
  ) => {
    const onImport = vi.fn(async () => ({ ok: true }));
    await act(() =>
      render(
        h(ImportModal, {
          recipes: [],
          jobs: [],
          processor: o.processor === undefined ? "ai" : o.processor,
          route: o.route as never,
          onImport,
          aiChoice: host?.api("import"),
          onCloseView: vi.fn(),
          onOpenNote: vi.fn(),
          actions: {} as never,
        }),
        g.root,
      ),
    );
    await type(g.root.querySelector("textarea")!, o.input ?? "https://example.org/r");
    return onImport;
  };

  it("sends the AI chosen beside the button, and starts nothing by choosing", async () => {
    const onImport = await open(two());
    expect(select()!.getAttribute("aria-label")).toBe("With which AI to read?");
    // The picker comes before the button in the page, so the tab order meets it first.
    const order = [...g.root.querySelectorAll("select, button.rz-knopf-haupt")].map((el) => el.tagName);
    expect(order).toEqual(["SELECT", "BUTTON"]);
    await choose(ID_B);
    expect(onImport).not.toHaveBeenCalled();
    await g.click("Fetch");
    expect(onImport).toHaveBeenCalledWith("https://example.org/r", ID_B);
  });

  it("shows no picker where the own AI does not read, and still sends the remembered choice", async () => {
    const host = two();
    host.kept.import = ID_B;
    const onImport = await open(host, { processor: "claude" });
    expect(select()).toBeNull();
    await g.click("Fetch");
    expect(onImport).toHaveBeenCalledWith("https://example.org/r", ID_B);
  });

  it("says in its pill that the AI reads only without recipe data, where the picker is shown for a website", async () => {
    await open(two());
    expect(g.text()).toContain("directly in the plugin; without recipe data, with your AI");
  });

  it("shows the picker for a social media link that is read with the own AI", async () => {
    const route = () => ({ via: "local", ai: true, fallback: null });
    const onImport = await open(two(), { processor: null, route, input: "https://www.instagram.com/reel/abc123/" });
    expect(select()).not.toBeNull();
    await g.click("Fetch");
    expect(onImport).toHaveBeenCalledWith("https://www.instagram.com/reel/abc123/", ID_A);
  });

  it("shows nothing with one AI and sends its id", async () => {
    const onImport = await open(choiceHost([info(ID_A)], ID_A));
    expect(g.root.querySelector(".rz-ki-wahl")).toBeNull();
    await g.click("Fetch");
    expect(onImport).toHaveBeenCalledWith("https://example.org/r", ID_A);
  });

  it("names the fixed AI and why the default was not taken, for the button", async () => {
    await open(choiceHost([info(ID_A, { ready: false }), info(ID_B)], ID_A));
    expect(select()).toBeNull();
    expect(g.root.querySelector(".rz-ki-wahl-fest")?.textContent).toBe(`AI ${ID_B}`);
    expect(g.button("Fetch").getAttribute("aria-describedby")).toBe("rz-import-ki");
  });

  it("draws again and sends nothing when another view changed the choice meanwhile", async () => {
    const host = two();
    const onImport = await open(host);
    host.kept.import = ID_B;
    await g.click("Fetch");
    expect(onImport).not.toHaveBeenCalled();
    expect(select()!.value).toBe(ID_B);
    await g.click("Fetch");
    expect(onImport).toHaveBeenCalledWith("https://example.org/r", ID_B);
  });

  it("sends no id without a host", async () => {
    const onImport = await open(undefined);
    await g.click("Fetch");
    expect(onImport).toHaveBeenCalledWith("https://example.org/r", undefined);
  });
});

const r = {
  path: "Recipes/A.md",
  title: "A",
  source: "https://example.org/a",
  importState: "fertig",
  ingredients: [],
  steps: [],
  tips: [],
  attempts: [],
  notes: [],
  images: [],
  imageSrcs: [],
} as unknown as RecipeView;

describe("Fetch again", () => {
  it('reads with the AI chosen beside the button "Read with my AI"', async () => {
    const host = two();
    const onPreview = vi.fn(async (useAi?: boolean) =>
      useAi
        ? { ok: false as const, message: "stop" }
        : { ok: false as const, message: "no recipe data", canUseAi: true },
    );
    await act(() =>
      render(
        h(RefetchModal, {
          r,
          onPreview,
          aiChoice: host.api("import"),
          onApply: vi.fn(),
          onCancel: vi.fn(),
          onCloseView: vi.fn(),
        }),
        g.root,
      ),
    );
    await act(() => new Promise((res) => setTimeout(res, 0)));
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledWith(undefined, undefined);
    expect(select()).not.toBeNull();
    await choose(ID_B);
    expect(onPreview).toHaveBeenCalledTimes(1);
    await g.click("Read with my AI");
    expect(onPreview).toHaveBeenLastCalledWith(true, ID_B);
  });
});

describe("feedback", () => {
  it("reads again with the AI chosen beside the button", async () => {
    const host = two();
    const preview = vi.fn(async () => ({ ok: false as const, message: "stop" }));
    const api: FeedbackApi = { way: () => ({ via: "ai", material: "page" }), preview, send: vi.fn() };
    await act(() =>
      render(
        h(FeedbackModal, {
          r,
          api,
          aiChoice: host.api("import"),
          onApply: vi.fn(),
          onCancel: vi.fn(),
          onCloseView: vi.fn(),
        }),
        g.root,
      ),
    );
    expect(g.text()).toContain("goes to the chosen AI");
    await type(g.root.querySelector("textarea")!, "Oven at 200 C");
    await choose(ID_B);
    expect(preview).not.toHaveBeenCalled();
    await g.click("Read again with my AI");
    expect(preview).toHaveBeenCalledWith("Recipes/A.md", "Oven at 200 C", ID_B);
  });
});
