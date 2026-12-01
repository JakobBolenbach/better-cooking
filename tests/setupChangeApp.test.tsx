// @vitest-environment jsdom
// The page "Settings" (#219, #250): a row in the navigation, categories, the guided changes with the current values, one step of the
// guide at a time (nothing saved by opening or going back, only the step's own button saves), and the option that starts the
// whole guide like the command.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { h as hh, render } from "preact";
import { act } from "preact/test-utils";
import { App } from "../src/ui/App";
import { fakePlugin } from "./setupPluginFake";
import { host, props, useGuide } from "./setupHarness";
import type { SetupHost } from "../src/ui/setupHost";
import { fakeStore } from "./settingsStoreFake";
import type { Category } from "../src/settingsCategories";

const g = useGuide();
const page = (over: Partial<SetupHost> = {}) => host({ due: false, way: "ai", ...over });
const open = async (h: SetupHost, cat: Category | null = "ai") =>
  g.mount({ setup: h, settings: fakeStore(), settingsStart: cat ?? undefined, start: { page: "settings" } });
const WRITES = ["setLanguage", "setNoteFormat", "setFolder", "useNone", "useAi", "confirmKey"] as const;
const written = (h: SetupHost) =>
  WRITES.filter((k) => (h[k] as unknown as { mock: { calls: unknown[] } }).mock.calls.length);
const choose = (select: HTMLSelectElement, value: string) =>
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
const typeKey = (v: string) =>
  act(() => {
    const input = g.root.querySelector<HTMLInputElement>('input[type="password"]')!;
    input.value = v;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
// A row of the page is a button with the name and the value; the others are found by their exact text.
const rowEl = (label: string) =>
  [...g.root.querySelectorAll<HTMLElement>(".rz-setup-aendern .rz-nav-zeile")].find(
    (b) => b.getAttribute("aria-label") === label || b.querySelector(".rz-nav-name")?.textContent === label,
  );
const click = (label: string) =>
  g.button(label) && !rowEl(label)
    ? g.click(label)
    : act(async () => {
        rowEl(label)!.click();
        await new Promise((r) => setTimeout(r, 0));
      });
// One heading shows (the h1 of a single step is only for the page landmark).
const shownHeadings = () => [...g.root.querySelectorAll("h1, h2")].filter((e) => !e.classList.contains("rz-sr"));
const title = () => g.root.querySelector("h1")?.textContent;
// The visible line of the category page (the live region for screen readers is `live`).
const saved = () => g.root.querySelector(".rz-setup-aendern > .rz-setup-ergebnis")?.textContent;
const live = () => g.root.querySelector('[role="status"][aria-live]');

describe("the entry", () => {
  it("a row Setup with its own heading in the navigation opens the page", async () => {
    await g.mount({ setup: page(), settings: fakeStore() });
    const nav = g.root.querySelector<HTMLElement>(".rz-seite")!;
    const rows = [...nav.querySelectorAll(".rz-nav-zeile")];
    expect(rows[rows.length - 1].textContent).toBe("Settings");
    // Not the icon of the button "Lists and view"
    expect(rows[rows.length - 1].querySelector("svg")?.innerHTML).not.toBe("");
    await g.click("Settings");
    expect(title()).toBe("Settings");
    expect(nav.querySelector(".rz-nav-zeile.aktiv")?.textContent).toBe("Settings");
  });
  it('on a phone the sheet "Lists and view" has the row too', async () => {
    await g.mount({ setup: page(), settings: fakeStore(), start: { view: true } });
    const sheet = g.root.querySelector<HTMLElement>(".rz-ansicht-listen")!;
    const button = [...sheet.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Settings")!;
    await act(() => void button.click());
    expect(title()).toBe("Settings");
  });
  it("without the guide's host (no plugin) there is no row", async () => {
    await g.mount({});
    expect([...g.root.querySelectorAll(".rz-nav-zeile")].map((b) => b.textContent)).not.toContain("Settings");
  });
  it("opening the page does not count the guide as seen", async () => {
    const h = page({ due: true });
    await g.mount({ setup: h, settings: fakeStore(), start: { page: "settings" } });
    expect(h.seen).not.toHaveBeenCalled();
  });
  it("a way back exists at narrow width: the back arrow goes to the overview", async () => {
    await open(page(), null);
    const back = g.root.querySelector<HTMLButtonElement>(".rz-ue-titelzeile .rz-nur-schmal")!;
    expect(back.getAttribute("aria-label")).toBe("Back");
    await act(() => void back.click());
    expect(g.root.querySelector(".rz-setup-aendern")).toBeNull();
    expect(g.root.querySelector(".rz-raster")).toBeTruthy();
  });
});

describe("the page shows what is set", () => {
  it("one short line per row, the name of a row without its value", async () => {
    await open(
      page({
        ai: () => ({
          preset: "gemini",
          needsKey: true,
          state: "ok",
          host: "",
          ready: true,
          model: "gemini-3.5-flash-lite",
        }),
      }),
    );
    // The explanation of video reading is no guided change (tests/videoSettings.test.tsx).
    const rows = [...g.root.querySelectorAll<HTMLElement>('.rz-setup-aendern .rz-nav-zeile:not([data-row="video"])')];
    expect(rows.map((b) => b.textContent)).toEqual([
      "Change AIGoogle Gemini · gemini-3.5-flash-lite",
      "Change how recipes come inYour own AI",
    ]);
    // The accessible name is the title, the value is the description.
    expect(rows[0].getAttribute("aria-label")).toBe("Change AI");
    expect(g.root.querySelector(`#${rows[0].getAttribute("aria-describedby")}`)?.textContent).toBe(
      "Google Gemini · gemini-3.5-flash-lite",
    );
  });
  it("an AI that is not set up says so; a folder that is missing says so", async () => {
    await open(page({ folderExists: false }));
    expect(g.text()).toContain("No own AI set up");
    await act(() => render(null, g.root));
    await open(page({ folderExists: false }), "recipes");
    expect(g.text()).toContain("Recipes (not created yet)");
  });
});

describe("one step at a time", () => {
  it.each([
    ["Change AI", "Your own AI", "ai"],
    ["Change how recipes come in", "How should recipes be added?", "ai"],
    ["Change recipe folder", "Your recipes", "recipes"],
  ] as const)("%s opens its step alone and writes nothing; Back returns to the row", async (row, heading, cat) => {
    const h = page();
    await open(h, cat);
    await click(row);
    expect(g.heading()).toBe(heading);
    // The heading has the focus, and only one heading shows.
    expect(document.activeElement?.id).toBe("rz-setup-ueberschrift");
    expect(shownHeadings().map((e) => e.textContent)).toEqual([heading]);
    // No step counter and no way past the step; the bar has Back.
    expect(g.step()).toBeUndefined();
    expect(g.button("Skip")).toBeUndefined();
    expect(g.button("Skip setup")).toBeUndefined();
    await g.click("Back");
    expect(title()).toBe(cat === "ai" ? "AI and import" : "Recipe folder and notes");
    expect(document.activeElement).toBe(rowEl(row));
    expect(saved() ?? "").toBe("");
    expect(written(h)).toEqual([]);
    expect(h.seen).not.toHaveBeenCalled();
  });
  it("the AI step has the same connection test, and Back after it saves nothing", async () => {
    const h = page();
    await open(h);
    await click("Change AI");
    await g.click("Test");
    expect(h.testAi).toHaveBeenCalledTimes(1);
    await g.click("Back");
    expect(written(h)).toEqual([]);
  });
  it("Use this AI saves exactly the AI, without touching the way, and confirms", async () => {
    const h = page();
    await open(h);
    await click("Change AI");
    const live1 = live();
    await g.click("Use this AI");
    expect(h.useAi).toHaveBeenCalledWith({ preset: "openai", key: "", model: "gpt" }, { keepWay: true });
    expect(written(h)).toEqual(["useAi"]);
    expect(title()).toBe("AI and import");
    expect(saved()).toBe("Saved.");
    // One live region that stays: its text changes, it is not built anew.
    expect(live()).toBeTruthy();
    expect(live()?.textContent).toBe("Saved.");
    expect(live1 && live1 === live()).toBe(true);
  });
  it("an AI that cannot be used stays on the step and says so", async () => {
    const h = page({ useAi: () => Promise.resolve(false) });
    await open(h);
    await click("Change AI");
    await g.click("Use this AI");
    expect(g.heading()).toBe("Your own AI");
    expect(saved() ?? "").toBe("");
    expect(g.text()).toContain("The key or the model is still missing. Enter it and test, or go back.");
    expect(g.text()).not.toContain("Later");
  });
  it("the folder is saved with Save, and only the folder; creating comes with Save", async () => {
    const h = page({
      folders: () => [
        { path: "Kochen", recipes: 34, exists: true },
        { path: "Recipes", recipes: 2, exists: true },
        { path: "Neu", recipes: 0, exists: false },
      ],
      createOffer: () => "Neu",
    });
    await open(h, "recipes");
    await click("Change recipe folder");
    // Nothing writes at once: no field for the note language; the new folder is offered and created only when pressed.
    expect(g.root.querySelectorAll("select")).toHaveLength(1);
    expect(g.button("Create and use the folder Neu")).toBeTruthy();
    expect(h.setFolder).not.toHaveBeenCalled();
    expect(g.button("Save")).toBeUndefined();
    await choose(g.root.querySelector("select")!, "Neu");
    expect(h.setFolder).not.toHaveBeenCalled();
    await g.click("Save");
    expect(h.setFolder).toHaveBeenCalledWith("Neu", true);
    expect(written(h)).toEqual(["setFolder"]);
    expect(saved()).toBe("Saved.");
  });
  it("the folder offered for creation is created by its button and leaves with Saved", async () => {
    const h = page({
      folders: () => [
        { path: "Recipes", recipes: 2, exists: true },
        { path: "Neu", recipes: 0, exists: false },
      ],
      createOffer: () => "Neu",
    });
    await open(h, "recipes");
    await click("Change recipe folder");
    await g.click("Create and use the folder Neu");
    expect(h.setFolder).toHaveBeenCalledWith("Neu", true);
    expect(saved()).toBe("Saved.");
  });
  it("the folder that is set but missing is created with Save", async () => {
    const h = page({
      folderExists: false,
      folders: () => [{ path: "Recipes", recipes: 0, exists: false }],
    });
    await open(h, "recipes");
    await click("Change recipe folder");
    await g.click("Save");
    expect(h.setFolder).toHaveBeenCalledWith("Recipes", true);
  });
  it("an unchanged folder has nothing to save: Back only, and no confirmation", async () => {
    const h = page();
    await open(h, "recipes");
    await click("Change recipe folder");
    expect(g.button("Save")).toBeUndefined();
    await g.click("Back");
    expect(saved() ?? "").toBe("");
  });
  it("the way of importing: Without AI is written with Save", async () => {
    const h = page();
    await open(h);
    await click("Change how recipes come in");
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="none"]')!.click());
    expect(h.useNone).not.toHaveBeenCalled();
    await g.click("Save");
    expect(written(h)).toEqual(["useNone"]);
    expect(saved()).toBe("Saved.");
  });
  it("the way of importing: nothing to save for Claude or GitHub, or for the way that is set", async () => {
    const h = page({ way: "none" });
    await open(h);
    await click("Change how recipes come in");
    // Already "Without AI": no button.
    expect(g.button("Save")).toBeUndefined();
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="none"]')!.click());
    expect(g.button("Save")).toBeUndefined();
    // Claude or GitHub: the card points to the settings; no save, no confirmation.
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="processor"]')!.click());
    expect(g.button("Open the settings")).toBeTruthy();
    expect(g.button("Save")).toBeUndefined();
    expect(g.button("Next")).toBeUndefined();
    await g.click("Back");
    expect(saved() ?? "").toBe("");
    expect(written(h)).toEqual([]);
  });
  it("the way of importing: the own AI goes on to the AI step (and sets the way), Back goes back step by step", async () => {
    const h = page({ way: "none" });
    await open(h);
    await click("Change how recipes come in");
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="ai"]')!.click());
    await g.click("Next");
    expect(g.heading()).toBe("Your own AI");
    await g.click("Back");
    expect(g.heading()).toBe("How should recipes be added?");
    await g.click("Next");
    await g.click("Use this AI");
    expect(h.useAi).toHaveBeenCalledWith({ preset: "openai", key: "", model: "gpt" });
    expect(title()).toBe("AI and import");
    expect(saved()).toBe("Saved.");
  });
  it("the confirmation goes away when another step is opened", async () => {
    await open(page());
    await click("Change AI");
    await g.click("Use this AI");
    expect(saved()).toBe("Saved.");
    await click("Change how recipes come in");
    expect(live()?.textContent).toBe("");
    await g.click("Back");
    expect(saved() ?? "").toBe("");
  });
});

describe("with the real service: the way of importing stays unless it is chosen", () => {
  const claude = { processor: "claude" as const, aiProvider: "openai" as const, aiPreset: "openai", aiModel: "m" };
  const mountReal = async () => {
    const t = fakePlugin({ returning: true, claude: true, settings: { ...claude, language: "en" } });
    await act(() =>
      render(
        hh(
          App,
          props({
            setup: { ...t.service.host(), due: false },
            settings: fakeStore(),
            settingsStart: "ai",
            start: { page: "settings" },
          }),
        ),
        g.root,
      ),
    );
    return t;
  };
  it("Change AI writes provider, model and key, not the processor", async () => {
    const t = await mountReal();
    await click("Change AI");
    await choose(g.root.querySelector("select")!, "gemini");
    await typeKey("sk-new");
    await g.click("Use this AI");
    expect(t.plugin.settings).toMatchObject({ aiPreset: "gemini", processor: "claude" });
    expect(t.secretWrites.length).toBe(1);
    expect(t.saves.some((s) => "processor" in s)).toBe(false);
  });
  it("Change how recipes come in, then the own AI, writes the processor", async () => {
    const t = await mountReal();
    await click("Change how recipes come in");
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="ai"]')!.click());
    await g.click("Next");
    await choose(g.root.querySelector("select")!, "gemini");
    await typeKey("sk-new");
    await g.click("Use this AI");
    expect(t.plugin.settings).toMatchObject({ aiPreset: "gemini", processor: "ai" });
  });
});

describe("the whole guide", () => {
  it("the row does what the command does: the same guide from its first step", async () => {
    const h = page();
    await g.mount({ setup: h });
    await g.mount({ setup: h, goto: { page: "setup", id: 1 } });
    const byCommand = g.root.querySelector(".rz-setup")!.innerHTML;
    await act(() => render(null, g.root));
    await open(h, "advanced");
    await click("Run the setup again");
    expect(g.step()).toBe("Step 1 of 5");
    expect(g.root.querySelector(".rz-setup")!.innerHTML).toBe(byCommand);
    expect(written(h)).toEqual([]);
  });
  it("leaving the guide counts as seen, like after the command", async () => {
    const h = page({ due: true });
    await open(h, "advanced");
    await click("Run the setup again");
    await g.click("Skip setup");
    expect(h.seen).toHaveBeenCalledTimes(1);
  });
});
