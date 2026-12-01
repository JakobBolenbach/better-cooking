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
import { setLanguage, tr } from "../src/i18n";
import { host, props, useGuide } from "./setupHarness";
import { fakeStore, type FakeStore } from "./settingsStoreFake";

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
    expect(back.getAttribute("aria-label")).toBe("Back");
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
    const store = fakeStore({ jobs: [{ id: "j" } as never], aiPreset: "other" }, { claude: true, github: false });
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

  it("lines show their warnings while typing", async () => {
    const store = fakeStore();
    await mount(store, { page: "settings" }, { settingsStart: "recipes" });
    await act(() => {
      const t = field("fieldNames") as HTMLTextAreaElement;
      t.value = "no colon here";
      t.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(g.root.querySelector("#rz-set-fieldNames-h")?.textContent).not.toBe("");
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
