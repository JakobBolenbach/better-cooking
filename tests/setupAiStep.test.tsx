// @vitest-environment jsdom
// The step of the own AI in the first-start guide (#195): Test and "Use this AI" work on a draft, Later and Back write nothing.
import { fakeStore } from "./settingsStoreFake";
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { host, useGuide } from "./setupHarness";
import type { AiSummary, SetupHost } from "../src/ui/setupHost";
import { presetById } from "../src/aiPresets";

const g = useGuide();
const summary =
  (o: Partial<AiSummary>): (() => AiSummary) =>
  () => ({
    preset: "openai",
    needsKey: true,
    state: "none",
    host: "",
    ready: false,
    model: "gpt",
    ...o,
  });
const toAi = async (over: Partial<SetupHost> = {}) => {
  const h2 = host({ way: "ai", ...over });
  await g.mount({ setup: h2, settings: fakeStore() });
  await g.click("Next");
  await g.click("Next");
  await g.click("Next");
  return h2;
};
const type = (selector: string, v: string) =>
  act(() => {
    const input = g.root.querySelector<HTMLInputElement>(selector)!;
    input.value = v;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const typeKey = (v: string) => type('input[type="password"]', v);

describe("what the step shows", () => {
  it("what is set up for an existing user", async () => {
    await toAi({ ai: summary({ state: "ok", host: "https://api.openai.com", ready: true }) });
    expect(g.text()).toContain("Set up now: OpenAI, key saved.");
  });
  it("nothing about a setup that is not there; the presets and the link to where to get a key", async () => {
    await toAi();
    expect(g.text()).not.toContain("Set up now");
    const options = [...g.root.querySelectorAll<HTMLOptionElement>("select option")].map((o) => o.textContent);
    expect(options).toContain("OpenAI");
    expect(options).toContain("Ollama (local)");
    expect(options).not.toContain("Other / own server");
    expect(g.root.querySelector<HTMLAnchorElement>("a[href^='https://platform.openai.com']")?.textContent).toBe(
      "Where to get a key",
    );
  });
  it("a local provider needs no key field and says so", async () => {
    await toAi({ ai: summary({ preset: "ollama", needsKey: false, ready: true }) });
    expect(g.root.querySelector('input[type="password"]')).toBeNull();
    expect(g.text()).toContain("No key needed");
  });
  it("asks to confirm a key that is not confirmed for the address", async () => {
    const h2 = await toAi({ ai: summary({ state: "unconfirmed", host: "https://api.openai.com" }) });
    await g.click("Confirm");
    expect(h2.confirmKey).toHaveBeenCalledTimes(1);
  });
  it("offers the key of another AI of the same address; a click uses it through Use this AI and finishes the step", async () => {
    const h2 = await toAi({ ai: summary({ sources: [{ id: "main", label: "Gemini" }] }) });
    await g.click("Use the key of Gemini");
    expect(h2.useAi).toHaveBeenCalledWith({ preset: "openai", key: "", model: "gpt", keyFrom: "main" });
    expect(g.text()).not.toContain("Use the key of Gemini");
  });
  it("offers it for a key that is saved for another address", async () => {
    const sources = [{ id: "main", label: "Gemini" }];
    await toAi({ ai: summary({ state: "foreign", host: "https://api.mistral.ai", sources }) });
    expect(g.text()).toContain("Use the key of Gemini");
  });
  it.each(["ok", "unconfirmed"] as const)("never offers it over a key that is %s", async (state) => {
    const sources = [{ id: "main", label: "Gemini" }];
    await toAi({ ai: summary({ state, host: "https://api.openai.com", ready: state === "ok", sources }) });
    expect(g.text()).not.toContain("Use the key of");
  });
  it("hides the offer once a key is typed, so the button never overwrites what is in the field", async () => {
    await toAi({ ai: summary({ sources: [{ id: "main", label: "Gemini" }] }) });
    await typeKey("sk-typed");
    expect(g.text()).not.toContain("Use the key of Gemini");
  });
  it("stays on the step with one message when the secret storage refused", async () => {
    const h2 = await toAi({
      ai: summary({ sources: [{ id: "main", label: "Gemini" }] }),
      useAi: vi.fn(() => Promise.resolve(false)),
    });
    await g.click("Use the key of Gemini");
    expect(h2.useAi).toHaveBeenCalledTimes(1);
    expect(g.text()).toContain("AI key could not be saved.");
  });
  it("says so, and not 'could not be saved', when the source is not allowed for this address any more", async () => {
    let gone = false;
    await toAi({
      ai: () => summary({ sources: gone ? [] : [{ id: "main", label: "Gemini" }] })(),
      useAi: vi.fn(() => {
        gone = true;
        return Promise.resolve(false);
      }),
    });
    await g.click("Use the key of Gemini");
    expect(g.text()).toContain("The key of Gemini cannot be used for this provider here any more.");
    expect(g.text()).not.toContain("could not be saved");
  });
  it("a server of one's own is set up in the settings", async () => {
    const h2 = await toAi({ ai: summary({ preset: "other", needsKey: false, ready: true }) });
    expect(g.text()).toContain("You set up your own server in the settings.");
    await g.click("Open the settings");
    // The options are on the page "Settings" of the view, no Obsidian dialog.
    expect(g.root.querySelector("h1")?.textContent).toBe("AI and import");
    expect(h2.seen).toHaveBeenCalled();
  });
});

describe("the model field", () => {
  it("shows the model that is set for a provider without a suggestion, and sends the typed one", async () => {
    const h2 = await toAi({ ai: summary({ preset: "lmstudio", needsKey: false, model: "loaded" }) });
    const field = () => g.root.querySelector<HTMLInputElement>('input[type="text"]')!;
    expect(field().value).toBe("loaded");
    await type('input[type="text"]', "my-model");
    await g.click("Test");
    expect(h2.testAi).toHaveBeenCalledWith({ preset: "lmstudio", key: "", model: "my-model" });
  });
  it("every provider has the field (#218): another provider fills in its suggestion, one without starts empty", async () => {
    const h2 = await toAi();
    const field = () => g.root.querySelector<HTMLInputElement>('input[type="text"]')!;
    expect(field().value).toBe("gpt");
    const select = g.root.querySelector<HTMLSelectElement>("select")!;
    select.value = "gemini";
    await act(() => void select.dispatchEvent(new Event("change", { bubbles: true })));
    expect(field().value).toBe(presetById("gemini")!.model);
    await type('input[type="text"]', "gemini-other");
    await g.click("Test");
    expect(h2.testAi).toHaveBeenCalledWith({ preset: "gemini", key: "", model: "gemini-other" });
    select.value = "lmstudio";
    await act(() => void select.dispatchEvent(new Event("change", { bubbles: true })));
    expect(field().value).toBe("");
  });
});

describe("Test", () => {
  it("sends the draft and saves nothing: typing the key calls nothing, the test is the only call", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    expect(h2.testAi).not.toHaveBeenCalled();
    await g.click("Test");
    expect(h2.testAi).toHaveBeenCalledWith({ preset: "openai", key: "sk-test", model: "gpt" });
    expect(h2.useAi).not.toHaveBeenCalled();
    expect(g.root.querySelector(".rz-setup-ergebnis.ok")?.textContent).toBe("Works: the AI answered with JSON.");
  });
  it("shows a failed test as a warning", async () => {
    await toAi({ testAi: () => Promise.resolve({ ok: false, kind: "key", message: "Key rejected." }) });
    await g.click("Test");
    expect(g.root.querySelector(".rz-setup-ergebnis.warn")?.textContent).toBe("Key rejected.");
  });
  it("the hint for another provider shows the key state the host reports for it", async () => {
    await toAi({
      ai: (preset) =>
        preset === "mistral"
          ? { preset, needsKey: true, state: "foreign", host: "https://api.openai.com", ready: true, model: "gpt" }
          : {
              preset: "openai",
              needsKey: true,
              state: "ok",
              host: "https://api.openai.com",
              ready: true,
              model: "gpt",
            },
    });
    expect(g.text()).not.toContain("belongs to");
    const select = g.root.querySelector<HTMLSelectElement>("select")!;
    select.value = "mistral";
    await act(() => void select.dispatchEvent(new Event("change", { bubbles: true })));
    expect(g.text()).toContain("The saved key belongs to https://api.openai.com. Enter the key for Mistral.");
  });
  it("a draft for another provider carries that provider and the key typed for it", async () => {
    const h2 = await toAi({
      ai: (preset) => summary({ state: preset && preset !== "openai" ? "none" : "ok", ready: true, host: "x" })(),
    });
    const select = g.root.querySelector<HTMLSelectElement>("select")!;
    select.value = "mistral";
    await act(() => void select.dispatchEvent(new Event("change", { bubbles: true })));
    // The saved key is not this provider's: the field is empty and asks for a new one.
    expect(g.root.querySelector<HTMLInputElement>('input[type="password"]')!.placeholder).toBe("sk-…");
    await typeKey("m-key");
    await g.click("Test");
    expect(h2.testAi).toHaveBeenCalledWith({ preset: "mistral", key: "m-key", model: presetById("mistral")!.model });
  });
});

describe("Use this AI, Later and Back", () => {
  it("Use this AI applies the draft and goes on when the AI can be used", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    await g.click("Use this AI");
    expect(h2.useAi).toHaveBeenCalledWith({ preset: "openai", key: "sk-test", model: "gpt" });
    expect(g.heading()).toBe("Your first recipe");
  });
  it("stays on the step and says what is missing when it cannot be used", async () => {
    await toAi({ useAi: vi.fn(() => Promise.resolve(false)) });
    await g.click("Use this AI");
    expect(g.heading()).toBe("Your own AI");
    expect(g.text()).toContain("The key or the model is still missing.");
  });
  it("Later and Back write nothing", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    await g.click("Later");
    expect(g.heading()).toBe("Your first recipe");
    await g.click("Back");
    await g.click("Back");
    for (const spy of [h2.useAi, h2.testAi, h2.useNone, h2.setFolder]) expect(spy).not.toHaveBeenCalled();
  });
  it("no button leaves the step while a test runs", async () => {
    let finish: (r: { ok: boolean; kind: "ok"; message: string }) => void = () => undefined;
    await toAi({ testAi: () => new Promise((r) => (finish = r)) });
    await act(() => void g.button("Test").click());
    for (const label of ["Back", "Later", "Use this AI"]) expect(g.button(label).hasAttribute("disabled")).toBe(true);
    await act(async () => finish({ ok: true, kind: "ok", message: "Works." }));
    expect(g.button("Back").hasAttribute("disabled")).toBe(false);
  });
});
