// @vitest-environment jsdom
// The page "Setup" (#219): a row in the navigation, the current values, one step of the guide at a time (nothing saved by
// opening or going back, only the step's own button saves), and the row that starts the whole guide like the command.
import { describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { host, useGuide } from "./setupHarness";
import type { SetupHost } from "../src/ui/setupHost";

const g = useGuide();
const page = (over: Partial<SetupHost> = {}) => host({ due: false, way: "ai", ...over });
const open = async (h: SetupHost) => g.mount({ setup: h, start: { page: "change" } });
const WRITES = ["setLanguage", "setNoteFormat", "setFolder", "useNone", "useAi", "confirmKey"] as const;
const written = (h: SetupHost) =>
  WRITES.filter((k) => (h[k] as unknown as { mock: { calls: unknown[] } }).mock.calls.length);
const choose = (select: HTMLSelectElement, value: string) =>
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
// A row of the page is a button with the name and the value; the others are found by their exact text.
const click = (label: string) => {
  const rowButton = [...g.root.querySelectorAll<HTMLElement>(".rz-nav-zeile")].find(
    (b) => b.querySelector(".rz-nav-name")?.textContent === label,
  );
  return rowButton && !g.button(label)
    ? act(async () => {
        rowButton.click();
        await new Promise((r) => setTimeout(r, 0));
      })
    : g.click(label);
};
const title = () => g.root.querySelector("h1")?.textContent;

describe("the entry", () => {
  it("a row Setup below the lists opens the page", async () => {
    await g.mount({ setup: page() });
    const nav = g.root.querySelector<HTMLElement>(".rz-seite")!;
    expect(nav.querySelector(".rz-nav-setup")).toBeTruthy();
    // After the lists: the row comes after the last list row of the sidebar.
    const rows = [...nav.querySelectorAll(".rz-nav-zeile")];
    expect(rows[rows.length - 1].textContent).toBe("Setup");
    await g.click("Setup");
    expect(title()).toBe("Setup");
    expect(g.root.querySelector(".rz-nav-setup .aktiv")).toBeTruthy();
  });
  it('on a phone the sheet "Lists and view" has the row too', async () => {
    await g.mount({ setup: page(), start: { view: true } });
    const sheet = g.root.querySelector<HTMLElement>(".rz-ansicht-listen")!;
    expect(sheet.querySelector(".rz-nav-setup")?.textContent).toBe("Setup");
    await act(() => void sheet.querySelector<HTMLElement>(".rz-nav-setup button")!.click());
    expect(title()).toBe("Setup");
  });
  it("without the guide's host (no plugin) there is no row", async () => {
    await g.mount({});
    expect(g.root.querySelector(".rz-nav-setup")).toBeNull();
  });
  it("opening the page does not count the guide as seen", async () => {
    const h = page({ due: true });
    await g.mount({ setup: h, start: { page: "change" } });
    await g.click("Setup");
    expect(h.seen).not.toHaveBeenCalled();
  });
});

describe("the page shows what is set", () => {
  it("one short line per row", async () => {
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
    const lines = [...g.root.querySelectorAll(".rz-setup-aendern .rz-nav-zeile")].map((b) => b.textContent);
    expect(lines).toEqual([
      "Change AIGoogle Gemini · gemini-3.5-flash-lite",
      "How recipes come inYour own AI",
      "Recipe folderRecipes (2 recipes)",
      "Run the setup againAll steps, one after the other",
    ]);
  });
  it("an AI that is not set up says so", async () => {
    await open(page());
    expect(g.text()).toContain("No own AI set up");
  });
});

describe("one step at a time", () => {
  it.each([
    ["Change AI", "Your own AI"],
    ["How recipes come in", "How should recipes be added?"],
    ["Recipe folder", "Your recipes"],
  ])("%s opens its step alone and writes nothing; Back returns", async (row, heading) => {
    const h = page();
    await open(h);
    await click(row);
    expect(g.heading()).toBe(heading);
    expect(title()).toBe(row);
    // No step counter and no way past the step; the bar has Back and the save button.
    expect(g.step()).toBeUndefined();
    expect(g.button("Skip")).toBeUndefined();
    expect(g.button("Skip setup")).toBeUndefined();
    expect(g.button("Back")).toBeTruthy();
    await g.click("Back");
    expect(title()).toBe("Setup");
    expect(g.text()).not.toContain("Saved.");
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
  it("Use this AI saves exactly the AI and returns with a confirmation", async () => {
    const h = page();
    await open(h);
    await click("Change AI");
    await g.click("Use this AI");
    expect(h.useAi).toHaveBeenCalledWith({ preset: "openai", key: "", model: "gpt" });
    expect(written(h)).toEqual(["useAi"]);
    expect(title()).toBe("Setup");
    expect(g.text()).toContain("Saved.");
  });
  it("an AI that cannot be used stays on the step and says so", async () => {
    const h = page({ useAi: () => Promise.resolve(false) });
    await open(h);
    await click("Change AI");
    await g.click("Use this AI");
    expect(g.heading()).toBe("Your own AI");
    expect(g.text()).not.toContain("Saved.");
    expect(g.text()).toContain("The key or the model is still missing. Enter it and test, or go back.");
  });
  it("the folder is saved with Save, and only the folder", async () => {
    const h = page();
    await open(h);
    await click("Recipe folder");
    // The language of the notes writes at once, so the step has no field for it here.
    expect(g.root.querySelectorAll("select")).toHaveLength(1);
    await choose(g.root.querySelector("select")!, "Kochen");
    expect(h.setFolder).not.toHaveBeenCalled();
    await g.click("Save");
    expect(h.setFolder).toHaveBeenCalledWith("Kochen", false);
    expect(written(h)).toEqual(["setFolder"]);
    expect(title()).toBe("Setup");
    expect(g.text()).toContain("Saved.");
  });
  it("the way of importing: Without AI is written with Save", async () => {
    const h = page();
    await open(h);
    await click("How recipes come in");
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="none"]')!.click());
    expect(h.useNone).not.toHaveBeenCalled();
    await g.click("Save");
    expect(written(h)).toEqual(["useNone"]);
    expect(g.text()).toContain("Saved.");
  });
  it("the way of importing: the own AI goes on to the AI step, Back goes back step by step", async () => {
    const h = page({ way: "none" });
    await open(h);
    await click("How recipes come in");
    await act(() => void g.root.querySelector<HTMLInputElement>('input[value="ai"]')!.click());
    await g.click("Next");
    expect(g.heading()).toBe("Your own AI");
    await g.click("Back");
    expect(g.heading()).toBe("How should recipes be added?");
    await g.click("Next");
    await g.click("Use this AI");
    expect(h.useAi).toHaveBeenCalledTimes(1);
    expect(title()).toBe("Setup");
    expect(g.text()).toContain("Saved.");
  });
  it("the confirmation goes away when another step is opened", async () => {
    await open(page());
    await click("Change AI");
    await g.click("Use this AI");
    await click("Recipe folder");
    await g.click("Back");
    expect(g.text()).not.toContain("Saved.");
  });
});

describe("the whole guide", () => {
  it("the row does what the command does: the same guide from its first step", async () => {
    const h = page();
    await g.mount({ setup: h });
    await g.mount({ setup: h, goto: { page: "setup", id: 1 } });
    const byCommand = g.root.querySelector(".rz-setup")!.innerHTML;
    await act(() => render(null, g.root));
    await open(h);
    await click("Run the setup again");
    expect(g.step()).toBe("Step 1 of 5");
    expect(g.root.querySelector(".rz-setup")!.innerHTML).toBe(byCommand);
    expect(written(h)).toEqual([]);
  });
  it("leaving the guide counts as seen, like after the command", async () => {
    const h = page({ due: true });
    await open(h);
    await click("Run the setup again");
    await g.click("Skip setup");
    expect(h.seen).toHaveBeenCalledTimes(1);
  });
});
