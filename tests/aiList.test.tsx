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
  const local = new Map<string, unknown>([["better-cooking-ai-key-host", "https://generativelanguage.googleapis.com"]]);
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
      secretStorage: {
        setSecret: (id: string, v: string) => void (v ? secrets.set(id, v) : secrets.delete(id)),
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
  return { svc: new AiService(host), settings: () => settings };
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
    };
    const api = {
      rows: () => [row({}), row({ id: "ab12cd34", label: "Claude", isDefault: false, editing: false })],
      canAdd: () => true,
      ...spy,
    } satisfies AiListApi;
    return { api, spy };
  };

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
        .find((b) => b.getAttribute("aria-label") === "Remove Claude and its key")!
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
