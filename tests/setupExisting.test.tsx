// @vitest-environment jsdom
// An existing user clicks through the first-start guide with the real SetupService (#195): pressing only Next and the main
// buttons must change nothing but `setupSeen`. Nothing they set up may be lost: not the processor, the folder, the
// languages, the AI provider, model and key.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { App } from "../src/ui/App";
import { SETUP_VERSION } from "../src/setup";
import { fakePlugin, type FakeOptions } from "./setupPluginFake";
import { props, useGuide } from "./setupHarness";

const g = useGuide();
const recipe = "---\ntype: recipe\n---\n# Soup\n\n## Ingredients\n- 1 egg\n";
const vault = { "Kochen/a.md": recipe, "Kochen/b.md": recipe };
const existing = (over: FakeOptions): FakeOptions => ({
  returning: true,
  files: vault,
  ...over,
  settings: { folder: "Kochen", language: "en", noteFormat: "en", ...over.settings },
});
const openai = {
  aiProvider: "openai" as const,
  aiEndpoint: "https://api.openai.com/v1",
  aiModel: "my-model",
  aiPreset: "openai",
};
const key = { value: "sk-saved", origin: "https://api.openai.com" };

async function clickThrough(o: FakeOptions, labels: string[]) {
  const t = fakePlugin(o);
  await act(() => render(h(App, props({ setup: t.service.host() })), g.root));
  expect(g.root.querySelector(".rz-setup")).toBeTruthy();
  for (const label of labels) await g.click(label);
  expect(g.root.querySelector(".rz-setup")).toBeNull();
  return t;
}

describe("an existing user who only presses Next and the main buttons", () => {
  it("with Claude set up loses nothing", async () => {
    const t = await clickThrough(existing({ claude: true, settings: { processor: "claude", ...openai }, key }), [
      "Next",
      "Next",
      "Next",
      "Go to my recipes",
      "Done",
    ]);
    expect(t.saves).toEqual([{ setupSeen: SETUP_VERSION }]);
    expect(t.secretWrites).toEqual([]);
  });
  it("with Automatic and a ready AI keeps Automatic, the provider, the model and the key", async () => {
    const t = fakePlugin(existing({ settings: { processor: "auto", ...openai }, key }));
    expect(t.service.host().way).toBe("ai");
    const done = await clickThrough(existing({ settings: { processor: "auto", ...openai }, key }), [
      "Next",
      "Next",
      "Next",
      "Use this AI",
      "Go to my recipes",
      "Done",
    ]);
    expect(done.saves).toEqual([{ setupSeen: SETUP_VERSION }]);
    expect(done.secretWrites).toEqual([]);
    expect(done.plugin.settings).toMatchObject({ processor: "auto", ...openai });
  });
  it("with the own AI chosen keeps it", async () => {
    const t = await clickThrough(existing({ settings: { processor: "ai", ...openai }, key }), [
      "Next",
      "Next",
      "Next",
      "Use this AI",
      "Go to my recipes",
      "Done",
    ]);
    expect(t.saves).toEqual([{ setupSeen: SETUP_VERSION }]);
  });
  it("without a processor keeps the settings too", async () => {
    const t = await clickThrough(existing({ settings: { processor: "none" } }), [
      "Next",
      "Next",
      "Next",
      "Go to my recipes",
      "Done",
    ]);
    expect(t.saves).toEqual([{ setupSeen: SETUP_VERSION }]);
  });
  it("sees what they have: the folder with its recipes and the current way", async () => {
    const t = fakePlugin(existing({ claude: true, settings: { processor: "claude" } }));
    await act(() => render(h(App, props({ setup: t.service.host(), recipes: props({}).recipes.slice(0, 2) })), g.root));
    await g.click("Next");
    expect(g.text()).toContain("Your recipe folder: Kochen, 2 recipes");
    await g.click("Next");
    expect(g.root.querySelector(".rz-setup-karte.an")?.textContent).toContain("Claude or GitHub");
    expect(g.root.querySelector(".rz-setup-marke")?.textContent).toBe("Current");
  });
});
