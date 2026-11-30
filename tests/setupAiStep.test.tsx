// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { host, useGuide } from "./setupHarness";
import type { SetupHost } from "../src/ui/setupHost";

// The step of the own AI in the first-start guide (#195): provider, key, test, nothing sent before the button.
const g = useGuide();

describe("the step of the own AI", () => {
  const toAi = async (over: Partial<SetupHost> = {}) => {
    const h2 = host({ way: "ai", ...over });
    await g.mount({ setup: h2 });
    await g.click("Next");
    await g.click("Next");
    await g.click("Next");
    return h2;
  };
  const typeKey = (v: string) =>
    act(() => {
      const input = g.root.querySelector<HTMLInputElement>('input[type="password"]')!;
      input.value = v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  it("shows what is set up for an existing user", async () => {
    await toAi({
      ai: () => ({ preset: "openai", needsKey: true, state: "ok", host: "https://api.openai.com", ready: true }),
    });
    expect(g.text()).toContain("Set up now: OpenAI, key saved.");
  });
  it("shows nothing about a setup that is not there, lists the presets and links to where to get a key", async () => {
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
  it("sends nothing before Test: typing the key calls nothing", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    expect(h2.saveAi).not.toHaveBeenCalled();
    expect(h2.testAi).not.toHaveBeenCalled();
  });
  it("Test saves the provider and the key, empties the field, tests and says the result in plain words", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    await g.click("Test");
    expect(h2.saveAi).toHaveBeenCalledWith({ preset: "openai", key: "sk-test", model: "" });
    expect(h2.testAi).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe("");
    expect(g.root.querySelector(".rz-setup-ergebnis.ok")?.textContent).toBe("Works: the AI answered with JSON.");
  });
  it("a failed test is shown as a warning", async () => {
    await toAi({ testAi: () => Promise.resolve({ ok: false, kind: "key", message: "Key rejected." }) });
    await g.click("Test");
    expect(g.root.querySelector(".rz-setup-ergebnis.warn")?.textContent).toBe("Key rejected.");
  });
  it("Use this AI applies the choice and goes on when the AI can be used", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    await g.click("Use this AI");
    expect(h2.saveAi).toHaveBeenCalledWith({ preset: "openai", key: "sk-test", model: "" });
    expect(h2.useAi).toHaveBeenCalled();
    expect(g.heading()).toBe("Your first recipe");
  });
  it("Use this AI stays on the step and says why when the AI cannot be used", async () => {
    await toAi({ useAi: vi.fn(() => false) });
    await g.click("Use this AI");
    expect(g.heading()).toBe("Your own AI");
    expect(g.text()).toContain("Enter the key and test it first, or choose Later.");
  });
  it("Later changes nothing", async () => {
    const h2 = await toAi();
    await typeKey("sk-test");
    await g.click("Later");
    expect(h2.saveAi).not.toHaveBeenCalled();
    expect(h2.useAi).not.toHaveBeenCalled();
    expect(g.heading()).toBe("Your first recipe");
  });
  it("a choice of another provider is applied only with the key for it; the saved key is not shown as its own", async () => {
    const h2 = await toAi({ ai: () => ({ preset: "openai", needsKey: true, state: "ok", host: "x", ready: true }) });
    const select = g.root.querySelector<HTMLSelectElement>("select")!;
    select.value = "mistral";
    await act(() => void select.dispatchEvent(new Event("change", { bubbles: true })));
    expect(g.root.querySelector<HTMLInputElement>('input[type="password"]')!.placeholder).toBe("sk-…");
    expect(h2.saveAi).not.toHaveBeenCalled();
    await typeKey("m-key");
    await g.click("Test");
    expect(h2.saveAi).toHaveBeenCalledWith({ preset: "mistral", key: "m-key", model: "" });
  });
  it("asks to confirm a key that is not confirmed for the address", async () => {
    const h2 = await toAi({
      ai: () => ({
        preset: "openai",
        needsKey: true,
        state: "unconfirmed",
        host: "https://api.openai.com",
        ready: false,
      }),
    });
    await g.click("Confirm");
    expect(h2.confirmKey).toHaveBeenCalledTimes(1);
  });
  it("a local provider needs no key field", async () => {
    await toAi({ ai: () => ({ preset: "ollama", needsKey: false, state: "none", host: "", ready: true }) });
    expect(g.root.querySelector('input[type="password"]')).toBeNull();
    expect(g.text()).toContain("No key needed");
  });
  it("a provider without a suggested model asks for the model", async () => {
    const h2 = await toAi({
      ai: () => ({ preset: "lmstudio", needsKey: false, state: "none", host: "", ready: false }),
    });
    const model = g.root.querySelector<HTMLInputElement>('input[type="text"]')!;
    await act(() => {
      model.value = "my-model";
      model.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await g.click("Test");
    expect(h2.saveAi).toHaveBeenCalledWith({ preset: "lmstudio", key: "", model: "my-model" });
  });
  it("a provider with a suggested model has no model field", async () => {
    await toAi();
    expect(g.root.querySelector('input[type="text"]')).toBeNull();
  });
  it("a server of one's own is set up in the settings", async () => {
    const h2 = await toAi({ ai: () => ({ preset: "other", needsKey: false, state: "none", host: "", ready: true }) });
    expect(g.text()).toContain("You set up your own server in the settings.");
    await g.click("Open the settings");
    expect(h2.openSettings).toHaveBeenCalled();
  });
});
