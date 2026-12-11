// @vitest-environment jsdom
// The choice of the own AI in the box of the receipt pictures (ADR 0022 decision 2, kind `receipt`): only AIs that are ready and
// do not refuse pictures; the box names the provider of the chosen one before the click; the click sends to that AI.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import type { VisionInfo } from "../src/receiptsAi";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import type { AiChoiceApi } from "../src/ui/aiPicker";
import { useGuide } from "./setupHarness";

const g = useGuide();
const A = "aaaaaaaa";
const B = "bbbbbbbb";
const picture = { name: "bon.png", data: new ArrayBuffer(4), kind: "image" as const, fileKind: "png" as const };
const info = (id: string, o: Partial<AiInfo> = {}): AiInfo => ({
  id,
  label: `AI ${id}`,
  ready: true,
  vision: "yes",
  ...o,
});
const vision = (provider: string, state: VisionInfo["state"] = "ready", unsure = false): VisionInfo => ({
  state,
  provider,
  model: `${provider}-m`,
  unsure,
});

/** The page over an own AI per id: the choice by the pure rule, what the box says per id, the click recorded. */
async function open(all: AiInfo[], said: Record<string, VisionInfo>, def = A) {
  const kept: Partial<Record<AiKind, string>> = {};
  const aiChoice: AiChoiceApi = {
    read: () => pickFor("receipt", all, def, kept.receipt),
    choose: (id) => void (kept.receipt = id),
  };
  const readWithAi = vi.fn(async () => ({ ok: false as const, message: "stop" }));
  const api = {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => ({ name: "bon.png", size: 4, read: async () => new ArrayBuffer(4) })),
    readFile: vi.fn(async () => ({ ok: false as const, message: "This is a picture.", aiSource: picture })),
    aiInfo: vi.fn((id: string | undefined) => said[id ?? def]),
    aiChoice,
    readWithAi,
    readText: vi.fn(),
    duplicate: vi.fn(),
    save: vi.fn(),
    priceBookStop: vi.fn(),
    openNote: vi.fn(),
  } as unknown as ReceiptsApi;
  g.root.classList.add("rz-app");
  await act(() => render(h(ReceiptsPage, { api, onBack: () => undefined }), g.root));
  await act(async () => {
    [...g.root.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent?.trim() === "Choose from Obsidian")!
      .click();
    await new Promise((r) => setTimeout(r, 0));
  });
  return { api, readWithAi, kept };
}
const select = () => g.root.querySelector<HTMLSelectElement>(".rz-bon-ki .rz-ki-wahl select");
const readButton = () => g.button("Read with my AI");

describe("the box of the receipt pictures", () => {
  it("names the provider of the chosen AI before the click and sends to it", async () => {
    const t = await open([info(A), info(B)], { [A]: vision("Alpha"), [B]: vision("Beta") });
    expect(g.text()).toContain("Alpha (model Alpha-m)");
    expect(select()!.getAttribute("aria-label")).toBe("With which AI to read the receipt?");
    await act(() => {
      select()!.value = B;
      select()!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(g.text()).toContain("Beta (model Beta-m)");
    expect(t.readWithAi).not.toHaveBeenCalled();
    await g.click("Read with my AI");
    expect(t.readWithAi).toHaveBeenCalledWith(picture, B);
  });

  it("puts the picker before the button", async () => {
    await open([info(A), info(B)], { [A]: vision("Alpha"), [B]: vision("Beta") });
    const order = [...g.root.querySelectorAll(".rz-bon-ki select, .rz-bon-ki button")].map((el) => el.tagName);
    expect(order).toEqual(["SELECT", "BUTTON"]);
  });

  it("takes the first AI that fits when the default has a model for text only, and says why", async () => {
    const t = await open([info(A, { vision: "no" }), info(B)], {
      [A]: vision("Alpha", "no-images"),
      [B]: vision("Beta"),
    });
    expect(select()).toBeNull();
    expect(g.root.querySelector(".rz-ki-wahl-fest")?.textContent).toBe(`AI ${B}`);
    expect(g.text()).toContain(`Your default AI AI ${A} cannot read pictures.`);
    expect(g.text()).toContain("Beta (model Beta-m)");
    expect(readButton().getAttribute("aria-describedby")).toBe("rz-bon-ki-wahl");
    await g.click("Read with my AI");
    expect(t.readWithAi).toHaveBeenCalledWith(picture, B);
  });

  it("marks an AI that may not take pictures as not sure, and keeps the note about it", async () => {
    await open([info(A), info(B, { vision: "unknown" })], { [A]: vision("Alpha"), [B]: vision("Beta", "ready", true) });
    expect([...select()!.options].map((o) => o.textContent)).toEqual([`AI ${A}`, `AI ${B} (not sure)`]);
    expect(g.text()).not.toContain("does not know whether your model understands pictures");
    await act(() => {
      select()!.value = B;
      select()!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(g.text()).toContain("does not know whether your model understands pictures");
  });

  it("keeps the existing message and offers no button when no AI takes pictures", async () => {
    await open([info(A, { vision: "no" }), info(B, { vision: "no" })], {
      [A]: vision("Alpha", "no-images"),
      [B]: vision("Beta", "no-images"),
    });
    expect(select()).toBeNull();
    expect(g.text()).toContain("does not take pictures");
    expect(g.text()).not.toContain("Read with my AI");
  });

  it("talks about the model that takes no pictures when the default has no key here and the other AI is for text only", async () => {
    const t = await open([info(A, { ready: false }), info(B, { vision: "no" })], {
      [A]: vision("Alpha", "none"),
      [B]: vision("Beta", "no-images"),
    });
    expect(t.api.aiInfo).toHaveBeenLastCalledWith(B);
    expect(g.text()).toContain("Beta-m at Beta does not take pictures");
    expect(g.text()).not.toContain("Read with my AI");
  });

  it("shows no picker with one AI", async () => {
    const t = await open([info(A)], { [A]: vision("Alpha") });
    expect(g.root.querySelector(".rz-bon-ki .rz-ki-wahl")).toBeNull();
    await g.click("Read with my AI");
    expect(t.readWithAi).toHaveBeenCalledWith(picture, A);
  });
});
