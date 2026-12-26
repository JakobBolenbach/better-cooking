// @vitest-environment jsdom
// The page "Settings" of the view (#250): categories, navigation, and fields that read and write the same store as the
// settings tab. Guided changes are covered in tests/setupChangeApp.test.tsx.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { h as hh, render } from "preact";
import { act } from "preact/test-utils";
import { App } from "../src/ui/App";
import { CATEGORIES, GUIDED } from "../src/settingsCategories";
import { SETTING_SPECS, specsIn } from "../src/settingsSpecs";
import { settingValue } from "../src/settingsSpec";
import type { AiListApi, AiRow } from "../src/settingsAiList";
import { setLanguage, tr } from "../src/i18n";
import { host, props, useGuide } from "./setupHarness";
import { fakeStore, type FakeStore } from "./settingsStoreFake";

Object.assign(window, { activeDocument: document, activeWindow: window });
const g = useGuide();
const mount = async (store: FakeStore, start: object = { page: "settings" }, extra: object = {}) =>
  g.mount({ setup: host({ due: false, way: "ai" }), settings: store, start, ...extra });
const title = () => g.root.querySelector("h1")?.textContent;
const rows = () => [...g.root.querySelectorAll<HTMLElement>(".rz-setup-aendern .rz-nav-zeile")];
const openCategory = (id: string) => act(() => void g.root.querySelector<HTMLElement>(`[data-row="${id}"]`)!.click());
const field = (id: string) => g.root.querySelector<HTMLElement>(`#rz-set-${id}`)!;
const type = (el: HTMLElement, value: string, event = "change") =>
  act(async () => {
    (el as HTMLInputElement).value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event(event, { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
  });

describe("the list of categories", () => {
  it("is called Settings and has every category with its one line", async () => {
    await mount(fakeStore());
    expect(title()).toBe("Settings");
    expect(rows().map((r) => r.querySelector(".rz-nav-name")?.textContent)).toEqual(CATEGORIES.map((c) => tr(c.name)));
    for (const r of rows()) {
      const line = g.root.querySelector(`#${r.getAttribute("aria-describedby")}`)?.textContent ?? "";
      expect(line.length).toBeGreaterThan(10);
    }
  });

  it("is in German too", async () => {
    setLanguage("de");
    await mount(fakeStore());
    expect(title()).toBe("Einstellungen");
    expect(g.text()).toContain("Rezeptordner und Notizen");
  });

  it("the old route name `change` still opens it", async () => {
    await mount(fakeStore(), { page: "change" });
    expect(title()).toBe("Settings");
    expect(rows()).toHaveLength(CATEGORIES.length);
  });

  it("the row in the navigation says Settings and has no second heading above it", async () => {
    await mount(fakeStore(), {});
    const nav = g.root.querySelector(".rz-seite")!;
    expect(nav.querySelector(".rz-nav-einstellungen")?.textContent).toBe("Settings");
    expect([...nav.querySelectorAll(".rz-nav-kopf")].map((e) => e.textContent)).not.toContain("Settings");
  });

  it("without the store (no plugin) there is no row", async () => {
    await g.mount({ setup: host({ due: false }) });
    expect(g.root.querySelector(".rz-nav-einstellungen")).toBeNull();
  });
});

describe("navigation", () => {
  it("a category opens a page with its name, line and a back arrow that is always visible; back returns to its row", async () => {
    await mount(fakeStore());
    await openCategory("look");
    expect(title()).toBe("Look and language");
    expect(document.activeElement?.id).toBe("rz-titel");
    const back = g.root.querySelector<HTMLButtonElement>(".rz-ue-titelzeile button")!;
    expect(back.getAttribute("aria-label")).toBe("Back to Settings");
    expect(back.classList.contains("rz-nur-schmal")).toBe(false);
    await act(() => void back.click());
    expect(title()).toBe("Settings");
    expect(document.activeElement).toBe(g.root.querySelector('[data-row="look"]'));
  });

  it("the arrow of the list leads to the overview", async () => {
    await mount(fakeStore());
    await act(() => void g.root.querySelector<HTMLButtonElement>(".rz-ue-titelzeile .rz-nur-schmal")!.click());
    expect(g.root.querySelector(".rz-setup-aendern")).toBeNull();
  });

  it("every category opens, shows its options and the guided changes that belong to it", async () => {
    await mount(fakeStore());
    for (const c of CATEGORIES) {
      await openCategory(c.id);
      expect(title()).toBe(tr(c.name));
      expect(g.root.querySelectorAll(".rz-set-feld").length).toBeGreaterThan(0);
      expect(g.root.querySelectorAll("section .rz-nav-zeile")).toHaveLength(GUIDED[c.id]?.length ?? 0);
      await act(() => void g.root.querySelector<HTMLButtonElement>(".rz-ue-titelzeile button")!.click());
    }
  });
});

describe("every setting is in the view", () => {
  it("each definition is drawn in its category (or its guided change is), with all dependent rows shown", async () => {
    // OpenAI's address under "Other": its rows (provider) and the rows for pictures of the own AI both apply.
    const store = fakeStore(
      {
        jobs: [{ id: "j" } as never],
        aiPreset: "other",
        aiProvider: "openai",
        aiEndpoint: "https://api.openai.com/v1",
        shopExperimental: true,
      },
      { claude: true, github: false },
    );
    await mount(store);
    for (const c of CATEGORIES) {
      await openCategory(c.id);
      for (const s of specsIn(c.id)) {
        if (s.viewStep) {
          expect(GUIDED[c.id]).toContain(s.viewStep);
          continue;
        }
        expect(g.root.querySelector(`#rz-set-${s.id}, [id="rz-set-${s.id}"]`), `${s.id} in ${c.id}`).toBeTruthy();
      }
      await act(() => void g.root.querySelector<HTMLButtonElement>(".rz-ue-titelzeile button")!.click());
    }
    expect(SETTING_SPECS.length).toBeGreaterThan(20);
  });

  it("rows that depend on another setting are not drawn until it applies", async () => {
    await mount(fakeStore(), { page: "settings" }, { settingsStart: "ai" });
    expect(field("syncWhileImporting")).toBeNull();
    expect(field("aiProvider")).toBeNull();
  });
});

describe("one store with the settings tab", () => {
  it("a toggle, a list and a text are written to the store the tab reads, and checked the same way", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "look" });
    const mode = field("mode") as HTMLSelectElement;
    mode.value = "dunkel";
    await act(async () => {
      mode.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(store.settings().mode).toBe("dunkel");
    const spec = SETTING_SPECS.find((s) => s.id === "mode")!;
    expect(settingValue(spec, store)).toBe("dunkel");
  });

  it("a toggle saves when switched", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "advanced" });
    const box = field("openOnStartup") as HTMLInputElement;
    await act(async () => void box.click());
    expect(store.settings().openOnStartup).toBe(true);
    expect((field("openOnStartup") as HTMLInputElement).checked).toBe(true);
  });

  it("a text is saved when the field is left; a bad value says why and is not saved", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "ai" });
    await type(field("aiEndpoint"), "nope");
    expect(store.saves).toEqual([]);
    expect(g.root.querySelector("#rz-set-aiEndpoint-h")?.textContent).toBe(tr("setAiEndpointInvalid"));
    expect((field("aiEndpoint") as HTMLInputElement).value).toBe("nope");
    await type(field("aiEndpoint"), "https://example.test/v1");
    expect(store.settings().aiEndpoint).toBe("https://example.test/v1");
    expect(g.root.querySelector("#rz-set-aiEndpoint-h")?.textContent).toBe("");
  });

  it("puts the cost per extra store and the cost per km behind More in Shopping", async () => {
    await mount(fakeStore({ shopExperimental: true }), { page: "settings" }, { settingsStart: "shopping" });
    const group = g.root.querySelector(".rz-setup-aendern > details.rz-set-weitere")!;
    expect(group.querySelector("summary")?.textContent).toBe("More settings");
    expect(group.querySelector("#rz-set-shopStoreCost")).not.toBeNull();
    expect(g.root.querySelector(".rz-setup-aendern > .rz-set-felder #rz-set-shopStoreCost")).toBeNull();
    expect(field("shopMaxStores")).toBeNull();
    expect(field("shopMinSaving")).not.toBeNull();
    expect(group.querySelector("#rz-set-shopKmCost")).not.toBeNull();
  });

  it("shows the short sentence of a setting once: no More block repeats the sentence of its own field (#657)", async () => {
    await mount(fakeStore({ shopExperimental: true }), { page: "settings" }, { settingsStart: "shopping" });
    const text = g.root.textContent ?? "";
    expect(text.split(tr("briefShopOld")).length - 1).toBe(1);
    const fields = [...g.root.querySelectorAll<HTMLElement>(".rz-set-feld")];
    expect(fields.length).toBeGreaterThan(3);
    for (const f of fields) {
      const brief = f.querySelector(".rz-setup-hinweis")?.textContent?.trim();
      for (const more of f.querySelectorAll(".rz-set-mehr")) {
        if (brief) expect(more.textContent ?? "", brief).not.toContain(brief);
      }
    }
  });

  it("always shows the cost per km under More, with the default", async () => {
    await mount(fakeStore({ shopExperimental: true }), { page: "settings" }, { settingsStart: "shopping" });
    const sel = ".rz-setup-aendern > details.rz-set-weitere #rz-set-shopKmCost";
    expect((g.root.querySelector(sel) as HTMLInputElement).value).toBe("0.3");
  });

  it("shows a stored cost per km under More", async () => {
    await mount(
      fakeStore({ shopKmCost: 0.8, shopExperimental: true }),
      { page: "settings" },
      { settingsStart: "shopping" },
    );
    const sel = ".rz-setup-aendern > details.rz-set-weitere #rz-set-shopKmCost";
    expect((g.root.querySelector(sel) as HTMLInputElement).value).toBe("0.8");
  });

  it("keeps the cost per km field while a value is typed (it does not unmount)", async () => {
    const store = fakeStore({ shopExperimental: true });
    await mount(store, { page: "settings" }, { settingsStart: "shopping" });
    const sel = "#rz-set-shopKmCost";
    const before = g.root.querySelector(sel) as HTMLInputElement;
    before.value = "0.5";
    await act(() => void before.dispatchEvent(new Event("input", { bubbles: true })));
    await act(() => void before.dispatchEvent(new Event("change", { bubbles: true })));
    expect(g.root.querySelector(sel)).toBe(before);
    expect(store.settings().shopKmCost).toBe(0.5);
  });

  it("names the More group differently from the More of a single setting", async () => {
    await mount(fakeStore({ shopExperimental: true }), { page: "settings" }, { settingsStart: "shopping" });
    const group = g.root.querySelector(".rz-set-weitere > summary")!;
    const names = [...g.root.querySelectorAll(".rz-set-feld summary")].map((s) => s.getAttribute("aria-label"));
    expect(group.getAttribute("aria-label")).toBe("More settings");
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => n?.startsWith("Show more about "))).toBe(true);
    expect(names).not.toContain(group.getAttribute("aria-label"));
  });

  it("shows no More group in Shopping while every setting in it is hidden, and shows it with the switch on", async () => {
    await mount(fakeStore({ shopExperimental: false }), { page: "settings" }, { settingsStart: "shopping" });
    expect(g.root.querySelector(".rz-set-weitere")).toBeNull();
    const box = () => field("shopExperimental") as HTMLInputElement;
    await act(async () => {
      box().click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector(".rz-set-weitere")).not.toBeNull();
    await act(async () => {
      box().click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector(".rz-set-weitere")).toBeNull();
  });

  it("a change from another device (the store) is shown when the page draws again", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "shopping" });
    expect((field("shoppingList") as HTMLInputElement).value).toBe("");
    await store.save({ shoppingList: "Lists/Buy.md" });
    await act(() =>
      render(
        hh(
          App,
          props({
            setup: host({ due: false }),
            settings: store,
            settingsStart: "shopping",
            start: { page: "settings" },
          }),
        ),
        g.root,
      ),
    );
    expect((field("shoppingList") as HTMLInputElement).value).toBe("Lists/Buy.md");
  });

  it("lines show their warnings once the text is saved, not on every key", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "recipes" });
    await act(() => {
      const t = field("fieldNames") as HTMLTextAreaElement;
      t.value = "no colon here";
      t.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(g.root.querySelector("#rz-set-fieldNames-h")?.textContent).toBe("");
    await act(async () => {
      field("fieldNames").dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("#rz-set-fieldNames-h")?.textContent).not.toBe("");
    expect(store.settings().fieldNames).toBe("no colon here");
  });

  it("a secret is typed once, goes to the secret storage, and is never shown", async () => {
    const store = fakeStore({}, { claude: true, github: false });
    await mount(store, { page: "settings" }, { settingsStart: "ai" });
    const id = "rezepte-claude-token";
    const input = field(id) as HTMLInputElement;
    expect(input.type).toBe("password");
    await type(input, "sk-secret-value");
    expect(store.secrets.get(id)).toBe("sk-secret-value");
    expect((field(id) as HTMLInputElement).value).toBe("");
    expect(g.root.innerHTML).not.toContain("sk-secret-value");
    expect(g.text()).toContain(tr("setSecretSaved"));
    expect(JSON.stringify(store.settings())).not.toContain("sk-secret-value");
    await act(() => void g.button(tr("setRemove")).click());
    expect(store.secrets.has(id)).toBe(false);
  });

  it("the key of the own AI is not an option here: the guided change covers it", async () => {
    await mount(fakeStore(), { page: "settings" }, { settingsStart: "ai" });
    expect(g.root.querySelectorAll('input[type="password"]').length).toBe(2);
  });

  it("the sound test and the volume use the store, not the settings", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "cook" });
    await act(() => void g.button(tr("setTimerTest")).click());
    expect(store.tested).toBe(1);
  });

  it("Run the setup again is an option of Advanced", async () => {
    await mount(fakeStore(), { page: "settings" }, { settingsStart: "advanced" });
    await act(async () => void g.button(tr("setupSettingsButton")).click());
    expect(g.step()).toBe("Step 1 of 5");
  });
});

describe("Show what's new in Advanced", () => {
  it("opens the page with every release from the settings, and is not the hint that comes by itself", async () => {
    const whatsNew = {
      version: "1.1.0",
      pending: [],
      all: [{ version: "1.1.0", de: ["Etwas Neues."], en: ["A new thing."] }],
      request: 0,
      onRequest: () => undefined,
      onSeen: () => undefined,
    };
    await mount(fakeStore(), { page: "settings" }, { settingsStart: "advanced", whatsNew });
    expect(g.root.querySelector('[role="dialog"]')).toBeNull();
    await act(() => void g.button(tr("whatsNewCommand")).click());
    expect(g.root.querySelector('[role="dialog"]')?.textContent).toContain("A new thing.");
  });
});

describe("the line at the end of the settings list", () => {
  it("names the version and opens What's new", async () => {
    const whatsNew = {
      version: "1.3.0",
      pending: [],
      all: [{ version: "1.3.0", de: ["Etwas Neues."], en: ["A new thing."] }],
      request: 0,
      onRequest: () => undefined,
      onSeen: () => undefined,
    };
    await mount(fakeStore(), { page: "settings" }, { whatsNew });
    const line = g.root.querySelector<HTMLElement>(".rz-set-fuss")!;
    expect(line.textContent).toBe("Better Cooking 1.3.0 · What's new");
    await act(() => void line.click());
    expect(g.root.querySelector('[role="dialog"]')?.textContent).toContain("A new thing.");
  });
  it("is not drawn without a version", async () => {
    await mount(fakeStore(), { page: "settings" });
    expect(g.root.querySelector(".rz-set-fuss")).toBeNull();
  });
});

describe("short texts and drafts", () => {
  it("shows one short sentence per option and the long explanation behind More", async () => {
    await mount(fakeStore({}, { claude: true, github: false }), { page: "settings" }, { settingsStart: "ai" });
    const processor = field("processor").closest(".rz-set-feld")!;
    expect(processor.querySelector("#rz-set-processor-d")?.textContent).toBe(tr("briefProcessor"));
    const more = processor.querySelector<HTMLDetailsElement>("details.rz-set-mehr")!;
    expect(more.open).toBe(false);
    expect(more.querySelector("summary")?.textContent).toBe("More");
    expect(more.textContent).toContain("Automatic: Claude if set up");
  });

  it("says Less and Less about X while a More is open, and Hide more settings for the group", async () => {
    await mount(
      fakeStore({ shopExperimental: true }, { claude: true, github: false }),
      { page: "settings" },
      { settingsStart: "ai" },
    );
    const more = field("processor").closest(".rz-set-feld")!.querySelector<HTMLDetailsElement>("details.rz-set-mehr")!;
    const summary = more.querySelector("summary")!;
    const closedName = summary.getAttribute("aria-label")!;
    await act(() => {
      more.open = true;
      more.dispatchEvent(new Event("toggle"));
    });
    expect(summary.textContent).toBe("Less");
    expect(summary.getAttribute("aria-label")).toBe(closedName.replace("Show more about ", "Show less about "));
  });

  it("the More settings group says Hide more settings while it is open", async () => {
    await mount(fakeStore({ shopExperimental: true }), { page: "settings" }, { settingsStart: "shopping" });
    const group = g.root.querySelector<HTMLDetailsElement>("details.rz-set-weitere")!;
    const summary = group.querySelector("summary")!;
    expect([summary.textContent, summary.getAttribute("aria-label")]).toEqual(["More settings", "More settings"]);
    await act(() => {
      group.open = true;
      group.dispatchEvent(new Event("toggle"));
    });
    expect([summary.textContent, summary.getAttribute("aria-label")]).toEqual([
      "Hide more settings",
      "Hide more settings",
    ]);
  });

  it("a text is saved after typing stops, without leaving the field", async () => {
    vi.useFakeTimers();
    try {
      const store = fakeStore();
      await mount(store, { page: "settings" }, { settingsStart: "shopping" });
      await act(() => {
        const t = field("shoppingList") as HTMLInputElement;
        t.value = "Lists/Buy.md";
        t.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(store.saves).toEqual([]);
      await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
      expect(store.settings().shoppingList).toBe("Lists/Buy.md");
      // What was typed stays in the field (a trailing space does not jump away while typing).
      expect((field("shoppingList") as HTMLInputElement).value).toBe("Lists/Buy.md");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a draft is saved when the page closes, the app goes to the background, or the page is hidden", async () => {
    const typeInto = (id: string, v: string) =>
      act(() => {
        const t = field(id) as HTMLInputElement;
        t.value = v;
        t.dispatchEvent(new Event("input", { bubbles: true }));
      });
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "shopping" });
    await typeInto("stores", "Rewe: Mehl");
    expect(store.settings().stores).toBe("");
    await act(() => render(null, g.root));
    expect(store.settings().stores).toBe("Rewe: Mehl");

    const second = fakeStore();
    await mount(second, { page: "settings" }, { settingsStart: "shopping" });
    await typeInto("shoppingList", "A.md");
    await act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(second.settings().shoppingList).toBe("A.md");

    const third = fakeStore();
    await act(() => render(null, g.root));
    await mount(third, { page: "settings" }, { settingsStart: "plan" });
    await typeInto("mealPlan", "B.md");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    await act(() => void document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(third.settings().mealPlan).toBe("B.md");
  });

  it("after a change of the address the saved key is checked: the same warning and Confirm as in the tab", async () => {
    const store = fakeStore();
    store.notice = { text: "This key was saved for another address.", confirmable: true };
    await mount(store, { page: "settings" }, { settingsStart: "ai" });
    expect(g.text()).toContain("This key was saved for another address.");
    await act(() => void g.button(tr("setAiConfirm")).click());
    expect(store.confirmed).toBe(1);
    expect(g.text()).not.toContain("This key was saved for another address.");
  });
});

describe("an invalid text", () => {
  it("stays in the field after the debounce and after the field is left, and only then says why", async () => {
    vi.useFakeTimers();
    try {
      const store = fakeStore();
      await mount(store, { page: "settings" }, { settingsStart: "ai" });
      await act(() => {
        const t = field("aiEndpoint") as HTMLInputElement;
        t.value = "nope";
        t.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
      // While typing: not written, nothing said yet, the text stays.
      expect(store.saves).toEqual([]);
      expect(g.root.querySelector("#rz-set-aiEndpoint-h")?.textContent).toBe("");
      expect((field("aiEndpoint") as HTMLInputElement).value).toBe("nope");
      await act(async () => {
        field("aiEndpoint").dispatchEvent(new Event("change", { bubbles: true }));
        field("aiEndpoint").dispatchEvent(new Event("blur"));
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(g.root.querySelector("#rz-set-aiEndpoint-h")?.textContent).toBe(tr("setAiEndpointInvalid"));
      expect((field("aiEndpoint") as HTMLInputElement).value).toBe("nope");
      expect(store.saves).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("More names the setting for screen readers", async () => {
    await mount(fakeStore(), { page: "settings" }, { settingsStart: "look" });
    const summary = field("palette").closest(".rz-set-feld")!.querySelector("summary")!;
    expect(summary.getAttribute("aria-label")).toBe("Show more about Colors");
    expect(summary.textContent).toBe("More");
  });
});

describe("Esc", () => {
  const esc = () =>
    act(
      () =>
        void g.root
          .querySelector(".rz-app")!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })),
    );
  it("goes back from a category to the list, and from the list to the overview", async () => {
    await mount(fakeStore(), { page: "settings" }, { settingsStart: "look" });
    expect(title()).toBe("Look and language");
    await esc();
    expect(title()).toBe("Settings");
    expect(g.root.querySelector(".rz-setup-aendern")).toBeTruthy();
    await esc();
    expect(g.root.querySelector(".rz-setup-aendern")).toBeNull();
  });
});

describe("the AI chosen in the list My AIs", () => {
  /** A list of two AIs; `edit` chooses one, `leave` is counted. */
  const withList = () => {
    let editing = "a";
    const leave = vi.fn(() => {
      editing = "a";
    });
    const row = (id: string): AiRow => ({
      id,
      label: id === "a" ? "Alpha" : "Beta",
      detail: "Gemini · m",
      key: "",
      keyWarn: false,
      hasKey: true,
      isDefault: id === "a",
      editing: id === editing,
      sources: [],
    });
    const api: AiListApi = {
      rows: () => [row("a"), row("b")],
      editing: () => editing,
      leave,
      canAdd: () => true,
      add: () => Promise.resolve(),
      edit: (id) => {
        editing = id;
      },
      setDefault: () => Promise.resolve(),
      remove: () => Promise.resolve(true),
      duplicate: () => Promise.resolve(undefined),
      keyOffer: () => ({ to: editing, sources: [] }),
      copyKey: () => true,
    };
    return { store: { ...fakeStore(), aiList: () => api } as FakeStore, leave };
  };

  it("stays chosen for a guided change on the page and is dropped when the category is left", async () => {
    const { store, leave } = withList();
    await mount(store);
    await openCategory("ai");
    await act(() => void g.root.querySelector<HTMLElement>('section [data-row="ai"]')!.click());
    expect(leave).not.toHaveBeenCalled();
    await g.click("Back");
    expect(leave).not.toHaveBeenCalled();
    await act(() => void g.root.querySelector<HTMLButtonElement>(".rz-ue-titelzeile button")!.click());
    expect(title()).toBe("Settings");
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("is dropped when the whole page is closed", async () => {
    const { store, leave } = withList();
    await mount(store, { page: "settings" }, { settingsStart: "ai" });
    await act(() => render(null, g.root));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("is not dropped by leaving another category", async () => {
    const { store, leave } = withList();
    await mount(store);
    await openCategory("look");
    await act(() => render(null, g.root));
    expect(leave).not.toHaveBeenCalled();
  });

  it("takes a draft that could not be saved away with it: it does not go to the next AI", async () => {
    vi.useFakeTimers();
    try {
      const { store } = withList();
      await mount(store, { page: "settings" }, { settingsStart: "ai" });
      await act(() => {
        const t = field("aiEndpoint") as HTMLInputElement;
        t.value = "ftp://not-valid";
        t.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => {
        g.root.querySelector<HTMLElement>('[data-ki="b"]')!.click();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect((field("aiEndpoint") as HTMLInputElement).value).toBe("");
      await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
      await act(() => void window.dispatchEvent(new Event("pagehide")));
      expect(store.saves).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
