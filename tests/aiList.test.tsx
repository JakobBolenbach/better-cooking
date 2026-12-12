// @vitest-environment jsdom
// The list "My AIs" (ADR 0022 plan step 3): the rows of the list API from the real AI service, and the view's list with its
// buttons (a tap selects, the star sets the default, the bin asks once more before it removes).
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { AiList } from "../src/ui/aiList";
import { aiListApi, editedAiSettings, type AiListApi, type AiRow } from "../src/settingsAiList";
import { AiService, type AiHost } from "../src/aiService";
import { NO_FLAT_AI, profileFromFlat } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();
const gemini = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai" as const,
  aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  aiModel: "gemini-flash",
};
const anthropic = { ...NO_FLAT_AI, aiPreset: "anthropic", aiModel: "claude-x" };

function realService() {
  let settings: Settings = {
    ...DEFAULTS,
    aiProfiles: [profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")],
    aiDefault: "main",
  };
  const secrets = new Map([["better-cooking-ai-key", "k1"]]);
  /** `on`: the secret storage refuses every write. */
  const lock = { on: false };
  const local = new Map<string, unknown>([["better-cooking-ai-key-host", "https://generativelanguage.googleapis.com"]]);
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
  return { svc: new AiService(host), settings: () => settings, lock, secrets };
}

describe("the rows of the list", () => {
  it("names each AI, marks the default and the AI being edited, and says when a key is missing here", () => {
    setLanguage("en");
    const { svc } = realService();
    const rows = aiListApi(svc).rows();
    expect(rows.map((r) => [r.label, r.detail, r.isDefault, r.editing, r.key])).toEqual([
      ["Google Gemini", "Google Gemini · gemini-flash", true, true, ""],
      ["Anthropic", "Anthropic · claude-x", false, false, "No key on this device"],
    ]);
    expect(rows[1].keyWarn).toBe(true);
  });

  it("names a new AI neutrally and a second model of one provider apart", async () => {
    setLanguage("de");
    const { svc } = realService();
    await aiListApi(svc).add();
    expect(aiListApi(svc).rows()[2].label).toBe("Neue KI");
    setLanguage("en");
    expect(aiListApi(svc).rows()[2].label).toBe("New AI");
  });

  it("says nothing about a key for an AI that needs none", async () => {
    const local = {
      ...NO_FLAT_AI,
      aiPreset: "ollama",
      aiProvider: "openai" as const,
      aiEndpoint: "http://localhost:11434/v1",
      aiModel: "llama",
    };
    const { svc } = realService();
    await svc.saveFlat("ab12cd34", local);
    expect(aiListApi(svc).rows()[1]).toMatchObject({ key: "", keyWarn: false });
  });

  it("tells the user when the secret storage refuses to remove a key or to copy one, and changes nothing", async () => {
    setLanguage("en");
    const { svc, lock, secrets, settings } = realService();
    await svc.saveFlat("ab12cd34", { aiPreset: "gemini", aiProvider: "openai", aiEndpoint: gemini.aiEndpoint });
    const told: string[] = [];
    const api = aiListApi(svc, (m) => told.push(m));
    lock.on = true;
    expect(api.copyKey("main", "ab12cd34")).toBe(false);
    expect(await api.remove("ab12cd34")).toBe(false);
    expect(told).toEqual(["AI key could not be saved.", "AI key could not be removed. The AI stays in the list."]);
    expect(settings().aiProfiles).toHaveLength(2);
    expect(secrets.get("better-cooking-ai-key")).toBe("k1");
    lock.on = false;
    expect(api.copyKey("main", "ab12cd34")).toBe(true);
    expect(await api.remove("ab12cd34")).toBe(true);
    expect(told).toHaveLength(2);
  });

  it("goes back to the default AI when the list is left", () => {
    const { svc } = realService();
    const api = aiListApi(svc);
    api.edit("ab12cd34");
    expect(api.editing()).toBe("ab12cd34");
    api.leave();
    expect(api.editing()).toBe("main");
  });

  it("says a new AI is not set up yet", async () => {
    setLanguage("en");
    const { svc } = realService();
    const api = aiListApi(svc);
    await api.add();
    const added = api.rows()[2];
    expect(added).toMatchObject({ detail: "Not set up yet", editing: true, key: "" });
  });
});

describe("the list in the view", () => {
  const row = (o: Partial<AiRow>): AiRow => ({
    id: "main",
    label: "Gemini",
    detail: "Google Gemini · g",
    key: "",
    keyWarn: false,
    hasKey: true,
    isDefault: true,
    editing: true,
    sources: [],
    ...o,
  });
  // The spies stay separate from the API object, so the test checks them without detaching a method from it.
  const fake = () => {
    const spy = {
      add: vi.fn(() => Promise.resolve()),
      edit: vi.fn(),
      setDefault: vi.fn(() => Promise.resolve()),
      remove: vi.fn(() => Promise.resolve(true)),
      copyKey: vi.fn(() => true),
      duplicate: vi.fn((_id: string) => Promise.resolve<string | undefined>("zz99zz99")),
    };
    const keyOffer = () => ({ to: "main", sources: [] });
    const api = {
      editing: () => "main",
      leave: vi.fn(),
      rows: () => [row({}), row({ id: "ab12cd34", label: "Claude", isDefault: false, editing: false })],
      canAdd: () => true,
      keyOffer,
      ...spy,
    } satisfies AiListApi;
    return { api, spy };
  };

  it("keeps the star's place for the default, filled and not a button, so every row has the same slots (#592)", async () => {
    setLanguage("en");
    const { api } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    const rows = [...g.root.querySelectorAll<HTMLElement>("li.rz-ki-zeile")];
    const slots = (r: HTMLElement) => [...r.children].filter((c) => c.classList.contains("rz-symbol")).length;
    expect(rows.map(slots)).toEqual([3, 3]);
    const mark = rows[0].querySelector<HTMLElement>(".rz-ki-stern-voll")!;
    expect(mark.tagName).toBe("SPAN");
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(rows[0].textContent).toContain("Default");
    expect(rows[1].querySelector(".rz-ki-stern-voll")).toBeNull();
  });

  it("selects on a tap, sets the default with the star and removes only after a second tap", async () => {
    setLanguage("en");
    const { api, spy } = fake();
    const changed = vi.fn();
    await act(() => render(h(AiList, { api, onChanged: changed }), g.root));
    const buttons = () => [...g.root.querySelectorAll<HTMLButtonElement>("button")];
    await act(() =>
      buttons()
        .find((b) => b.textContent?.includes("Claude"))!
        .click(),
    );
    expect(spy.edit).toHaveBeenCalledWith("ab12cd34");
    await act(() =>
      buttons()
        .find((b) => b.getAttribute("aria-label") === "Set as default: Claude")!
        .click(),
    );
    expect(spy.setDefault).toHaveBeenCalledWith("ab12cd34");
    await act(() =>
      buttons()
        .find((b) => b.getAttribute("aria-label") === "Remove: Claude")!
        .click(),
    );
    expect(spy.remove).not.toHaveBeenCalled();
    await act(() =>
      buttons()
        .find((b) => b.textContent === "Remove Claude and its key")!
        .click(),
    );
    expect(spy.remove).toHaveBeenCalledWith("ab12cd34");
    // The default has no star; the AI being edited is pressed.
    expect(buttons().some((b) => b.getAttribute("aria-label") === "Set as default: Gemini")).toBe(false);
    expect(
      buttons()
        .find((b) => b.textContent?.includes("Gemini"))!
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  const click = (el: Element | null | undefined) => act(async () => void (el as HTMLElement).click());
  const byLabel = (label: string) => g.root.querySelector(`button[aria-label="${label}"]`);
  const byText = (text: string) => [...g.root.querySelectorAll("button")].find((b) => b.textContent === text);

  it("keeps Add an AI focusable at the limit: aria-disabled, no disabled, and a click does nothing", async () => {
    const { api, spy } = fake();
    await act(() => render(h(AiList, { api: { ...api, canAdd: () => false }, onChanged: vi.fn() }), g.root));
    const add = g.root.querySelector<HTMLButtonElement>("[data-ki-add]")!;
    expect(add.disabled).toBe(false);
    expect(add.getAttribute("aria-disabled")).toBe("true");
    await click(add);
    expect(spy.add).not.toHaveBeenCalled();
    expect(g.text()).toContain("5");
  });

  it("puts the focus on the row of the AI after Set as default, and on Add an AI after Remove", async () => {
    const { api } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    await click(byLabel("Set as default: Claude"));
    expect(document.activeElement).toBe(g.root.querySelector('[data-ki="ab12cd34"]'));
    await click(byLabel("Remove: Claude"));
    await click(byText("Remove Claude and its key"));
    expect(document.activeElement).toBe(g.root.querySelector("[data-ki-add]"));
  });

  it("leaves the focus where it is when the secret storage refused the removal", async () => {
    const { api, spy } = fake();
    spy.remove.mockResolvedValue(false);
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    await click(byLabel("Remove: Claude"));
    await click(byText("Remove Claude and its key"));
    expect(spy.remove).toHaveBeenCalled();
    // The AI stays, so does its bin, and it gets the focus back; the question is closed.
    expect(document.activeElement).toBe(byLabel("Remove: Claude"));
    expect(g.root.querySelector("[data-ki-ask]")).toBeNull();
  });

  it("shows a visible question in the row at the first click, with the focus on it, and nothing is removed yet (#572)", async () => {
    const { api, spy } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    expect(g.root.querySelector("[data-ki-ask]")).toBeNull();
    await click(byLabel("Remove: Claude"));
    const ask = g.root.querySelector<HTMLElement>('[data-ki-ask="ab12cd34"]')!;
    // The text is in the page, directly in the row of that AI, not only in an attribute.
    expect(ask.closest("li")).toBe(g.root.querySelector('[data-ki="ab12cd34"]')!.closest("li"));
    expect(ask.textContent).toContain("This removes Claude and its key on this device.");
    expect([...ask.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Remove Claude and its key",
      "Cancel",
    ]);
    expect(document.activeElement).toBe(ask);
    expect(spy.remove).not.toHaveBeenCalled();
  });

  it("closes the question with Cancel or Escape, removes nothing and returns the focus to the bin", async () => {
    const { api, spy } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    await click(byLabel("Remove: Claude"));
    await click(byText("Cancel"));
    expect(g.root.querySelector("[data-ki-ask]")).toBeNull();
    expect(document.activeElement).toBe(byLabel("Remove: Claude"));
    // Esc in the view goes through the page (the view's own Esc handling runs before any listener of an element).
    let esc: (() => void) | null = null;
    await act(() => render(h(AiList, { api, onChanged: vi.fn(), registerAsk: (c) => (esc = c) }), g.root));
    await click(byLabel("Remove: Claude"));
    expect(esc).not.toBeNull();
    await act(async () => esc!());
    expect(g.root.querySelector("[data-ki-ask]")).toBeNull();
    expect(document.activeElement).toBe(byLabel("Remove: Claude"));
    expect(spy.remove).not.toHaveBeenCalled();
    // Closed: nothing is registered any more, so Esc goes on to the way back.
    expect(esc).toBeNull();
  });

  it("names no key and no other vault for an AI without a key, and keeps the note for main with one", async () => {
    const { api } = fake();
    const rows = () => [
      row({ hasKey: false }),
      row({ id: "ab12cd34", label: "Claude", isDefault: false, editing: false }),
    ];
    await act(() => render(h(AiList, { api: { ...api, rows }, onChanged: vi.fn() }), g.root));
    await click(byLabel("Remove: Gemini"));
    const ask = g.root.querySelector('[data-ki-ask="main"]')!;
    expect(ask.textContent).toContain("This removes Gemini.");
    expect(ask.textContent).not.toMatch(/key|vault/);
    expect([...ask.querySelectorAll("button")][0].textContent).toBe("Remove Gemini");
    await click(byLabel("Remove: Claude"));
    expect(g.root.querySelector('[data-ki-ask="ab12cd34"]')!.textContent).toContain("and its key on this device");
  });

  it("locks the button of the question at its click, so a second click removes nothing twice", async () => {
    const { api, spy } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    await click(byLabel("Remove: Claude"));
    const yes = byText("Remove Claude and its key") as HTMLButtonElement;
    await act(async () => {
      yes.click();
      yes.click();
    });
    expect(spy.remove).toHaveBeenCalledTimes(1);
  });

  it("keeps one question open per list, and warns about other vaults only for the first AI (main)", async () => {
    const { api } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    await click(byLabel("Remove: Gemini"));
    const shared = "another vault on this device uses Better Cooking";
    expect(g.root.querySelector('[data-ki-ask="main"]')!.textContent).toContain(shared);
    await click(byLabel("Remove: Claude"));
    expect(g.root.querySelectorAll("[data-ki-ask]")).toHaveLength(1);
    expect(g.root.querySelector('[data-ki-ask="ab12cd34"]')!.textContent).not.toContain("vault");
  });

  it("says it in German too, without a dash", async () => {
    setLanguage("de");
    const { api } = fake();
    await act(() => render(h(AiList, { api, onChanged: vi.fn() }), g.root));
    await click(byLabel("Entfernen: Gemini"));
    const text = g.root.querySelector('[data-ki-ask="main"]')!.textContent;
    expect(text).toContain("Entfernt Gemini und den Schlüssel auf diesem Gerät.");
    expect(text).toContain(
      "Nutzt ein anderer Vault auf diesem Gerät Better Cooking, kann ihm dieser Schlüssel danach auch fehlen.",
    );
    expect(text).not.toMatch(/[–—]/);
    setLanguage("en");
  });

  it("draws Use the key of … like the other small buttons", async () => {
    const { api } = fake();
    const rows = () => [
      row({}),
      row({
        id: "ab12cd34",
        label: "Claude",
        isDefault: false,
        editing: false,
        key: "No key",
        keyWarn: true,
        sources: [{ id: "main", label: "Gemini" }],
      }),
    ];
    await act(() => render(h(AiList, { api: { ...api, rows }, onChanged: vi.fn() }), g.root));
    const use = [...g.root.querySelectorAll("button")].find((b) => b.textContent === "Use the key of Gemini")!;
    expect(use.className).toBe("rz-knopf rz-knopf-klein");
  });

  it("duplicates an AI with a button per row, focuses the copy, and offers none at the limit", async () => {
    const { api, spy } = fake();
    const rows = () => [...api.rows(), row({ id: "zz99zz99", label: "Claude", isDefault: false, editing: false })];
    await act(() => render(h(AiList, { api: { ...api, rows }, onChanged: vi.fn() }), g.root));
    await click(byLabel("Duplicate: Claude"));
    expect(spy.duplicate).toHaveBeenCalledWith("ab12cd34");
    expect(document.activeElement).toBe(g.root.querySelector('[data-ki="zz99zz99"]'));
    await act(() => render(h(AiList, { api: { ...api, canAdd: () => false }, onChanged: vi.fn() }), g.root));
    expect(byLabel("Duplicate: Claude")).toBeNull();
  });

  it("has no buttons without the list API (a store of a test)", async () => {
    await act(() => render(h(AiList, { onChanged: () => undefined }), g.root));
    expect(g.root.querySelector("#rz-set-aiList")).toBeTruthy();
    expect(g.root.querySelectorAll("button")).toHaveLength(0);
  });
});

describe("the settings the AI rows see", () => {
  it("show and change the AI selected in the list, and send other keys to the settings", async () => {
    const { svc, settings } = realService();
    const saves: Partial<Settings>[] = [];
    const store = editedAiSettings(
      settings,
      (patch) => {
        saves.push(patch);
        return Promise.resolve();
      },
      svc,
    );
    expect(store.settings().aiModel).toBe("gemini-flash");
    svc.edit("ab12cd34");
    expect(store.settings().aiModel).toBe("claude-x");
    await store.save({ aiModel: "claude-y", processor: "ai" });
    expect(settings().aiProfiles?.find((x) => x.id === "ab12cd34")?.model).toBe("claude-y");
    expect(settings().aiProfiles?.find((x) => x.id === "main")?.model).toBe("gemini-flash");
    expect(saves).toEqual([{ processor: "ai" }]);
  });
});
