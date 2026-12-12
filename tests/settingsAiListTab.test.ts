// @vitest-environment jsdom
// The list "My AIs" in Obsidian's settings tab (ADR 0022 plan step 3): the rows, the buttons and the focus after a change, on
// the real AI service and the fake Setting.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { Setting, notices } from "./stubs/obsidianFake";
import { installDomPolyfill } from "../dev/domPolyfill";
import { AiService, type AiHost } from "../src/aiService";
import { NO_FLAT_AI, profileFromFlat } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";
import { aiListApi } from "../src/settingsAiList";
import { aiListRow } from "../src/settingsAiListTab";
import { aiKeyRow } from "../src/settingsAi";
import { AI_KEY_ID } from "../src/ai";
import type { RowContext } from "../src/settingsRows";
import { fakeStore } from "./settingsStoreFake";

installDomPolyfill();
(HTMLElement.prototype as { setText?: (t: string) => void }).setText = function (this: HTMLElement, t: string) {
  this.textContent = t;
};
(HTMLElement.prototype as { toggle?: (on: boolean) => void }).toggle = function (this: HTMLElement, on: boolean) {
  this.hidden = !on;
};
Object.assign(window, { activeDocument: document, activeWindow: window });

const gemini = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai" as const,
  aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  aiModel: "gemini-flash",
};
const anthropic = { ...NO_FLAT_AI, aiPreset: "anthropic", aiModel: "claude-x" };

function setup() {
  let settings: Settings = {
    ...DEFAULTS,
    aiProfiles: [profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")],
    aiDefault: "main",
  };
  const secrets = new Map([["better-cooking-ai-key", "k1"]]);
  const local = new Map<string, unknown>([["better-cooking-ai-key-host", "https://generativelanguage.googleapis.com"]]);
  const lock = { on: false };
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
      secretStorage: {
        setSecret: (id: string, v: string) => {
          if (lock.on) throw new Error("locked");
          if (v) secrets.set(id, v);
          else secrets.delete(id);
        },
      } as never,
    },
    get settings() {
      return settings;
    },
    secret: (id) => secrets.get(id) ?? null,
    save: (change) => {
      settings = { ...settings, ...change };
      return Promise.resolve();
    },
    noteFormat: () => makeNoteFormat("en").format,
  };
  const svc = new AiService(host);
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  let redraws = 0;
  const store = {
    ...fakeStore(),
    aiList: () => aiListApi(svc, (m) => void notices.push(m)),
  };
  let afterRedraw = () => undefined as unknown;
  const ctx = {
    store,
    refresh: () => undefined,
    redraw: () => {
      redraws++;
      afterRedraw();
    },
  } as unknown as RowContext;
  const draw = () => {
    container.replaceChildren();
    const setting = new Setting(container);
    aiListRow(ctx).render(setting as never);
    return setting;
  };
  const buttons = () => [...container.querySelectorAll("button")];
  /** Presses the button with this text, in the row of one AI (the first row with it if none is named). */
  const press = async (text: string, id = "") => {
    const scope = id ? container.querySelector(`[data-ki="${id}"]`)! : container;
    [...scope.querySelectorAll("button")].find((b) => b.textContent === text)!.click();
    await vi.advanceTimersByTimeAsync(5);
  };
  return {
    svc,
    ctx,
    local,
    onRedraw: (f: () => unknown) => (afterRedraw = f),
    secrets,
    lock,
    draw,
    container,
    buttons,
    press,
    settings: () => settings,
    redraws: () => redraws,
  };
}

beforeEach(() => {
  setLanguage("en");
  notices.length = 0;
  vi.useFakeTimers();
});

describe("the list in the settings tab", () => {
  it("draws a row per AI with its marks and the key line, and Add an AI as a button", () => {
    const t = setup();
    const s = t.draw();
    const rows = [...t.container.querySelectorAll(".rz-tab-ki-zeile")];
    expect(rows.map((r) => r.querySelector(".rz-tab-ki-name")?.textContent)).toEqual(["Google Gemini", "Anthropic"]);
    expect(rows[0].textContent).toContain("Default");
    expect(rows[1].textContent).toContain("No key on this device");
    expect(s.controls[0].text).toBe("Add an AI");
    expect(s.controls[0].buttonEl.dataset.kiAdd).toBe("");
  });

  it("keeps the place of Set as default for the default as a disabled Default, so the buttons line up (#592)", () => {
    const t = setup();
    t.draw();
    const rows = [...t.container.querySelectorAll<HTMLElement>(".rz-tab-ki-zeile")];
    const labels = (r: HTMLElement) => [...r.querySelectorAll<HTMLButtonElement>(".rz-tab-ki-knoepfe > button")];
    const mark = labels(rows[0]).find((b) => b.textContent === "Default")!;
    expect(mark.disabled).toBe(true);
    expect(labels(rows[1]).some((b) => b.textContent === "Set as default")).toBe(true);
    expect(labels(rows[1]).some((b) => b.textContent === "Default")).toBe(false);
  });

  it("Edit chooses the AI for the rows below, Set as default makes it the default, and each draws the tab again", async () => {
    const t = setup();
    t.draw();
    await t.press("Edit");
    expect(t.svc.editingId()).toBe("ab12cd34");
    await t.press("Set as default");
    expect(t.settings().aiDefault).toBe("ab12cd34");
    expect(t.redraws()).toBe(2);
  });

  it("Remove asks once more, and then removes the AI", async () => {
    const t = setup();
    t.draw();
    await t.press("Remove", "ab12cd34");
    expect(t.svc.profiles()).toHaveLength(2);
    await t.press("Remove Anthropic", "ab12cd34");
    expect(t.svc.profiles().map((p) => p.id)).toEqual(["main"]);
  });

  it("shows the question as text with two buttons; the key and the other-vault sentence only where they apply (#572)", async () => {
    const t = setup();
    t.draw();
    expect(t.container.querySelector(".rz-tab-ki-frage")).toBeNull();
    // Anthropic has no key on this device: no key in the sentence, no note on other vaults.
    await t.press("Remove", "ab12cd34");
    const ask = t.container.querySelector(".rz-tab-ki-frage")!;
    expect(ask.textContent).toContain("This removes Anthropic.");
    expect(ask.textContent).not.toContain("key");
    expect([...ask.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Remove Anthropic", "Cancel"]);
    expect(document.activeElement).toBe(ask);
    expect(ask.getAttribute("aria-labelledby")).toBe(ask.querySelector("p")!.id);
    expect(t.container.querySelector('[data-ki="ab12cd34"] [data-ki-bin]')!.getAttribute("aria-expanded")).toBe("true");
    // One question per list: opening the other closes this one. The first AI has a key, in the fixed slot.
    await t.press("Remove", "main");
    expect(t.container.querySelectorAll(".rz-tab-ki-frage")).toHaveLength(1);
    const first = t.container.querySelector(".rz-tab-ki-frage")!;
    expect(first.textContent).toContain("This removes Google Gemini and its key on this device.");
    expect(first.textContent).toContain("another vault on this device");
    expect([...first.querySelectorAll("button")][0].textContent).toBe("Remove Google Gemini and its key");
    expect(t.container.querySelector('[data-ki="ab12cd34"] [data-ki-bin]')!.getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  it("keeps the note on other vaults for the first AI with a key that is unconfirmed or for another address", async () => {
    const t = setup();
    t.local.set("better-cooking-ai-key-host", "https://other.example");
    t.draw();
    await t.press("Remove", "main");
    expect(t.container.querySelector(".rz-tab-ki-frage")!.textContent).toContain("another vault");
  });

  it("Cancel and Escape close the question, remove nothing and return the focus to Remove", async () => {
    const t = setup();
    t.draw();
    await t.press("Remove", "ab12cd34");
    await t.press("Cancel", "ab12cd34");
    expect(t.container.querySelector(".rz-tab-ki-frage")).toBeNull();
    expect(document.activeElement).toBe(t.container.querySelector('[data-ki="ab12cd34"] [data-ki-bin]'));
    await t.press("Remove", "ab12cd34");
    t.container
      .querySelector(".rz-tab-ki-frage")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(t.container.querySelector(".rz-tab-ki-frage")).toBeNull();
    expect(document.activeElement).toBe(t.container.querySelector('[data-ki="ab12cd34"] [data-ki-bin]'));
    expect(t.svc.profiles()).toHaveLength(2);
  });

  it("locks the button of the question at the first click, so one removal is asked once", async () => {
    const t = setup();
    t.draw();
    const spy = vi.spyOn(t.svc, "remove");
    await t.press("Remove", "ab12cd34");
    const yes = [...t.container.querySelectorAll<HTMLButtonElement>(".rz-tab-ki-frage button")][0];
    yes.click();
    expect(yes.disabled).toBe(true);
    yes.click();
    await vi.advanceTimersByTimeAsync(5);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("puts the focus on the row of the AI after Set as default, and on Add an AI after Remove", async () => {
    const t = setup();
    const s = t.draw();
    t.container.appendChild(s.controls[0].buttonEl);
    await t.press("Set as default", "ab12cd34");
    expect(document.activeElement?.closest('[data-ki="ab12cd34"]')).toBeTruthy();
    // The tab is drawn again by the real tab; here the same elements stay, so the add button is the one that gets the focus.
    await t.press("Remove", "ab12cd34");
    await t.press("Remove Anthropic", "ab12cd34");
    expect(document.activeElement).toBe(s.controls[0].buttonEl);
  });

  it("tells the user when the secret storage refuses, and leaves the AI and its key", async () => {
    const t = setup();
    t.draw();
    t.lock.on = true;
    await t.press("Remove", "ab12cd34");
    await t.press("Remove Anthropic", "ab12cd34");
    expect(notices).toEqual(["AI key could not be removed. The AI stays in the list."]);
    expect(t.svc.profiles()).toHaveLength(2);
    expect(t.secrets.get("better-cooking-ai-key")).toBe("k1");
    // The row has a warning line ("No key on this device", also .mod-warning): the focus still goes to the bin, not to it.
    expect(document.activeElement).toBe(t.container.querySelector('[data-ki="ab12cd34"] [data-ki-bin]'));
  });

  it("Duplicate copies the AI and its key, redraws, and puts the focus on the copy; none at the limit", async () => {
    const t = setup();
    t.draw();
    // The real tab draws itself again on a redraw; the copy is a row of that new drawing when the focus is set.
    t.onRedraw(() => t.draw());
    await t.press("Duplicate", "main");
    const copy = t.svc.profiles().find((x) => x.id !== "main" && x.id !== "ab12cd34")!;
    expect(t.svc.editingId()).toBe(copy.id);
    expect(t.secrets.get(`better-cooking-ai-key-${copy.id}`)).toBe("k1");
    expect(t.redraws()).toBe(1);
    expect(document.activeElement?.closest(`[data-ki="${copy.id}"]`)).toBeTruthy();
    await t.press("Duplicate", "main");
    await t.press("Duplicate", "main");
    t.draw();
    expect(t.svc.profiles()).toHaveLength(5);
    expect(t.buttons().some((b) => b.textContent === "Duplicate")).toBe(false);
  });

  const keyRow = (t: ReturnType<typeof setup>) => {
    const s = new Setting(t.container);
    aiKeyRow(t.ctx).render(s as never);
    return s;
  };
  const offers = (s: Setting) => s.controls.filter((c) => c.text?.startsWith("Use the key of"));

  it("offers Use the key of … in the key field of the edited AI once it has the address of an AI with a key", async () => {
    const t = setup();
    await t.svc.add();
    // A new AI has no address: nothing to offer. With the address of the first AI the key field offers its key.
    expect(offers(keyRow(t))).toEqual([]);
    await t.svc.saveFlat(t.svc.editingId(), {
      aiPreset: "gemini",
      aiProvider: "openai",
      aiEndpoint: gemini.aiEndpoint,
    });
    const use = offers(keyRow(t));
    expect(use.map((c) => c.text)).toEqual(["Use the key of Google Gemini (gemini-flash)"]);
    await use[0].fire();
    expect(t.secrets.get(`better-cooking-ai-key-${t.svc.editingId()}`)).toBe("k1");
    expect(t.redraws()).toBe(1);
  });

  it("offers it over a key for another address, never over an unconfirmed one or a saved one", async () => {
    const t = setup();
    await t.svc.add();
    const id = t.svc.editingId();
    await t.svc.saveFlat(id, { aiPreset: "gemini", aiProvider: "openai", aiEndpoint: gemini.aiEndpoint, aiModel: "m" });
    t.secrets.set(`better-cooking-ai-key-${id}`, "old");
    // Saved but not bound: unconfirmed, it may be a good key.
    expect(offers(keyRow(t))).toEqual([]);
    t.local.set(`better-cooking-ai-key-host-${id}`, "https://api.mistral.ai");
    expect(offers(keyRow(t))).toHaveLength(1);
    t.local.set(`better-cooking-ai-key-host-${id}`, "https://generativelanguage.googleapis.com");
    expect(offers(keyRow(t))).toEqual([]);
  });

  it("draws the tab again after a key was typed, so the offer goes", async () => {
    const t = setup();
    const s = keyRow(t);
    s.controls[0].setValue("sk-typed");
    s.controls[0].inputEl.dispatchEvent(new Event("change"));
    expect(t.redraws()).toBe(1);
  });

  it("offers no key in the list row over an unconfirmed key, and names the Duplicate button like the view", async () => {
    const t = setup();
    await t.svc.saveFlat("ab12cd34", { aiPreset: "gemini", aiProvider: "openai", aiEndpoint: gemini.aiEndpoint });
    t.secrets.set("better-cooking-ai-key-ab12cd34", "unbound");
    t.draw();
    expect(t.buttons().some((b) => b.textContent?.startsWith("Use the key of"))).toBe(false);
    const dup = t.container.querySelector('[data-ki="main"] button[aria-label]');
    expect(dup?.getAttribute("aria-label")).toBe("Duplicate: Google Gemini (gemini-flash)");
  });

  it("asks before Remove at the key field removes the key, with the note on other vaults for the first AI (#572)", async () => {
    const t = setup();
    t.ctx.store.setSecret(AI_KEY_ID, "AI key", "k1");
    const s = keyRow(t);
    const remove = s.controls.find((c) => c.text === "Remove")!;
    t.container.appendChild(remove.buttonEl);
    await remove.fire();
    // Nothing is removed yet; the question stands under the field, with the focus on it.
    expect(t.ctx.store.secretSaved(AI_KEY_ID)).toBe(true);
    const ask = s.descEl.querySelector(".rz-tab-ki-frage")!;
    expect(ask.textContent).toContain("This removes the key of Google Gemini on this device.");
    expect(ask.textContent).toContain("another vault on this device");
    expect(document.activeElement).toBe(ask);
    expect([...ask.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Remove the key of Google Gemini",
      "Cancel",
    ]);
    // Cancel closes it and returns the focus; the key stays.
    ask.querySelectorAll("button")[1].click();
    expect(s.descEl.querySelector(".rz-tab-ki-frage")).toBeNull();
    expect(document.activeElement).toBe(remove.buttonEl);
    expect(t.ctx.store.secretSaved(AI_KEY_ID)).toBe(true);
    // Confirmed: the key goes.
    await remove.fire();
    s.descEl.querySelector<HTMLButtonElement>(".rz-tab-ki-frage button")!.click();
    expect(t.ctx.store.secretSaved(AI_KEY_ID)).toBe(false);
    expect(s.descEl.querySelector(".rz-tab-ki-frage")).toBeNull();
  });

  it("offers Use the key of … only for an AI of the same address without a key", async () => {
    const t = setup();
    await t.svc.saveFlat("ab12cd34", { aiPreset: "gemini", aiProvider: "openai", aiEndpoint: gemini.aiEndpoint });
    t.draw();
    await t.press("Use the key of Google Gemini (gemini-flash)");
    expect(t.secrets.get("better-cooking-ai-key-ab12cd34")).toBe("k1");
  });
});
