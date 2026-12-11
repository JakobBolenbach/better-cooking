// @vitest-environment jsdom
import { fakeStore } from "./settingsStoreFake";
import { describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { host, useGuide } from "./setupHarness";
import type { SetupHost } from "../src/ui/setupHost";
import type { AppProps } from "../src/ui/App";

// The first-start guide in the App (#195): when it opens, how a step leads to the next, what each step writes (through the
// host) and that leaving it in any way counts as seen once.
const g = useGuide();

describe("the guide opens by itself", () => {
  it("while it is due, instead of the overview", async () => {
    await g.mount({ setup: host() });
    expect(g.root.querySelector("h1")?.textContent).toBe("Set up Better Cooking");
    expect(g.step()).toBe("Step 1 of 4");
    expect(g.root.querySelector(".rz-raster")).toBeNull();
  });
  it("not when it was seen: the overview shows", async () => {
    await g.mount({ setup: host({ due: false }) });
    expect(g.root.querySelector(".rz-setup")).toBeNull();
    expect(g.text()).toContain("R");
  });
  it("without a host (no plugin) there is no guide", async () => {
    await g.mount({});
    expect(g.root.querySelector(".rz-setup")).toBeNull();
  });
  it("a request for the page opens it again when it was seen", async () => {
    const seen = host({ due: false });
    await g.mount({ setup: seen });
    expect(g.root.querySelector(".rz-setup")).toBeNull();
    await g.mount({ setup: seen, goto: { page: "setup", id: 1 } });
    expect(g.root.querySelector(".rz-setup")).toBeTruthy();
    expect(seen.seen).not.toHaveBeenCalled();
  });
});

describe("a view built for a request does not start on the guide", () => {
  it.each([
    ["an import", { start: { importRecipe: true } }],
    ["a page", { start: { page: "plan" as const } }],
    ["a recipe", { start: { recipe: "Recipes/R1.md" } }],
    ["a goto request", { goto: { page: "shopping" as const, id: 1 } }],
  ])("%s", async (_name, app) => {
    const h2 = host();
    await g.mount({ setup: h2, ...app });
    expect(g.root.querySelector(".rz-setup")).toBeNull();
    await act(() => render(null, g.root));
    // It was never shown, so leaving it is not "seen": the guide stays due for the next normal opening.
    expect(h2.seen).not.toHaveBeenCalled();
  });
  it("the host can build the view quietly (due false): overview, not seen", async () => {
    const h2 = host({ due: false });
    await g.mount({ setup: h2, settings: fakeStore() });
    await act(() => render(null, g.root));
    expect(h2.seen).not.toHaveBeenCalled();
  });
});

describe("steps and navigation", () => {
  it("Next, Skip and Back move between the steps; Back is missing on the first one", async () => {
    await g.mount({ setup: host() });
    expect(g.button("Back")).toBeUndefined();
    await g.click("Next");
    expect(g.step()).toBe("Step 2 of 4");
    expect(g.heading()).toBe("Your recipes");
    await g.click("Skip");
    expect(g.step()).toBe("Step 3 of 4");
    await g.click("Back");
    expect(g.step()).toBe("Step 2 of 4");
  });
  it("the own AI adds a step; without it the guide goes from the imports to the first recipe", async () => {
    await g.mount({ setup: host() });
    await g.click("Skip");
    await g.click("Skip");
    await g.click("Skip");
    expect(g.heading()).toBe("Your first recipe");
    await g.click("Back");
    const own = g.root.querySelector<HTMLInputElement>('input[value="ai"]')!;
    await act(() => own.click());
    expect(g.step()).toBe("Step 3 of 5");
    await g.click("Next");
    expect(g.heading()).toBe("Your own AI");
    expect(g.step()).toBe("Step 4 of 5");
    await g.click("Later");
    expect(g.step()).toBe("Step 5 of 5");
    expect(g.heading()).toBe("Your first recipe");
  });
  it("the first recipe leads to a closing page with Done and Back, without Skip (#218)", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Skip");
    await g.click("Skip");
    await g.click("Skip");
    // The cards are the only ways on (#225): no Next or Skip under them.
    expect(g.button("Next")).toBeUndefined();
    expect(g.button("Skip")).toBeUndefined();
    await g.click("Go to my recipes");
    expect(g.heading()).toBe("All set");
    expect(g.step()).toBe("Step 4 of 4");
    expect(g.button("Skip")).toBeUndefined();
    expect(g.button("Skip setup")).toBeUndefined();
    expect(g.button("Done")).toBeTruthy();
    expect(h2.seen).not.toHaveBeenCalled();
    await g.click("Back");
    expect(g.heading()).toBe("Your first recipe");
  });
  it("shows the heading of the step to the keyboard", async () => {
    await g.mount({ setup: host() });
    await g.click("Next");
    expect(document.activeElement?.id).toBe("rz-setup-ueberschrift");
  });
});

describe("welcome and recipe folder", () => {
  it("writes the language and says that it is an existing user", async () => {
    const setLanguageSpy = vi.fn();
    await g.mount({ setup: host({ returning: true, setLanguage: setLanguageSpy }) });
    expect(g.text()).toContain("You already use Better Cooking");
    const select = g.root.querySelector<HTMLSelectElement>("select")!;
    select.value = "de";
    await act(() => void select.dispatchEvent(new Event("change", { bubbles: true })));
    expect(setLanguageSpy).toHaveBeenCalledWith("de");
  });
  it("lists the folders with their recipes and says how many the folder has", async () => {
    await g.mount({ setup: host() });
    await g.click("Next");
    const [folder] = [...g.root.querySelectorAll<HTMLSelectElement>("select")];
    expect([...folder.options].map((o) => o.textContent)).toEqual(["Kochen (34 recipes)", "Recipes (2 recipes)"]);
    expect(g.text()).toContain("Your recipe folder: Recipes, 2 recipes");
  });
  it("a folder that was chosen but not applied writes nothing when the step is left with Skip or Back", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    const [folder] = [...g.root.querySelectorAll<HTMLSelectElement>("select")];
    folder.value = "Kochen";
    await act(() => void folder.dispatchEvent(new Event("change", { bubbles: true })));
    expect(g.text()).toContain("Your recipe folder: Kochen, 34 recipes");
    await g.click("Skip");
    await g.click("Back");
    // The step starts from the settings again; Next with no change writes nothing.
    expect(g.text()).toContain("Your recipe folder: Recipes, 2 recipes");
    await g.click("Next");
    await g.click("Back");
    await g.click("Back");
    expect(h2.setFolder).not.toHaveBeenCalled();
  });
  it("Next writes the folder that was chosen", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    const [folder] = [...g.root.querySelectorAll<HTMLSelectElement>("select")];
    folder.value = "Kochen";
    await act(() => void folder.dispatchEvent(new Event("change", { bubbles: true })));
    await g.click("Next");
    expect(h2.setFolder).toHaveBeenCalledWith("Kochen", false);
    expect(g.step()).toBe("Step 3 of 4");
  });
  it("offers to create a folder that is missing and uses it on request", async () => {
    const h2 = host({
      folders: () => [{ path: "Recipes", recipes: 0, exists: false }],
      createOffer: () => "Recipes",
    });
    await g.mount({ setup: h2, recipes: [] });
    await g.click("Next");
    expect(g.text()).toContain("The folder Recipes does not exist yet.");
    await g.click("Create and use the folder Recipes");
    expect(h2.setFolder).toHaveBeenCalledWith("Recipes", true);
  });
  it("Next creates a folder that was chosen but does not exist yet; it never switches to a missing one silently", async () => {
    const h2 = host({
      folders: () => [
        { path: "Recipes", recipes: 2, exists: true },
        { path: "Baking", recipes: 0, exists: false },
      ],
    });
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    const [folder] = [...g.root.querySelectorAll<HTMLSelectElement>("select")];
    folder.value = "Baking";
    await act(() => void folder.dispatchEvent(new Event("change", { bubbles: true })));
    expect(g.text()).toContain("The folder Baking does not exist yet.");
    await g.click("Next");
    expect(h2.setFolder).toHaveBeenCalledWith("Baking", true);
  });
  it("an existing folder is not created again", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    const [folder] = [...g.root.querySelectorAll<HTMLSelectElement>("select")];
    folder.value = "Kochen";
    await act(() => void folder.dispatchEvent(new Event("change", { bubbles: true })));
    await g.click("Next");
    expect(h2.setFolder).toHaveBeenCalledWith("Kochen", false);
  });
  it("makes no offer when the host makes none", async () => {
    await g.mount({ setup: host() });
    await g.click("Next");
    expect(g.button("Create and use the folder Recipes")).toBeUndefined();
  });
  it("writes the language of new notes", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    const notes = g.root.querySelectorAll<HTMLSelectElement>("select")[1];
    notes.value = "en";
    await act(() => void notes.dispatchEvent(new Event("change", { bubbles: true })));
    expect(h2.setNoteFormat).toHaveBeenCalledWith("en");
  });
});

describe("the three ways of importing", () => {
  const toImports = async (over: Partial<SetupHost> = {}) => {
    const h2 = host(over);
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    await g.click("Next");
    return h2;
  };
  it("shows all three cards and marks the one that matches the settings as current", async () => {
    await toImports({ way: "processor" });
    expect([...g.root.querySelectorAll(".rz-setup-karte-titel")].map((e) => e.textContent)).toEqual([
      "Without AI",
      "Your own AI",
      "Claude or GitHub",
    ]);
    const current = [...g.root.querySelectorAll(".rz-setup-karte")].filter((c) => c.querySelector(".rz-setup-marke"));
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain("Claude or GitHub");
    expect(current[0].classList.contains("an")).toBe(true);
  });
  it("the processor card explains, links to the guide and opens the settings; it writes nothing itself", async () => {
    const h2 = await toImports({ way: "processor" });
    const link = g.root.querySelector<HTMLAnchorElement>(".rz-setup-karte a")!;
    expect(link.href).toContain("user-guide.md#processors");
    expect(link.rel).toBe("noopener");
    await g.click("Open the settings");
    expect(g.root.querySelector("h1")?.textContent).toBe("AI and import");
    expect(h2.useNone).not.toHaveBeenCalled();
  });
  it("chosing Without AI writes none and warns that a set up way is no longer used", async () => {
    const h2 = await toImports({ way: "processor" });
    await act(() => g.root.querySelector<HTMLInputElement>('input[value="none"]')!.click());
    expect(g.text()).toContain("stays saved");
    await g.click("Next");
    expect(h2.useNone).toHaveBeenCalledTimes(1);
  });
  it("Next without a choice writes nothing, whatever the settings are", async () => {
    for (const way of ["none", "processor", "ai"] as const) {
      const h2 = host({ way });
      await g.mount({ setup: h2, settings: fakeStore() });
      await g.click("Next");
      await g.click("Next");
      await g.click("Next");
      expect(h2.useNone).not.toHaveBeenCalled();
      await act(() => render(null, g.root));
    }
  });
  it("title and text of a card are its label: a tap on the text chooses it (#218), the text is the description", async () => {
    await toImports({ way: "none" });
    const radio = g.root.querySelector<HTMLInputElement>('input[value="ai"]')!;
    const text = g.root.querySelector<HTMLElement>(`#${radio.getAttribute("aria-describedby")}`)!;
    expect(text.textContent).toContain("Any AI provider");
    expect(radio.labels?.[0].contains(text)).toBe(true);
    expect(radio.checked).toBe(false);
    await act(() => text.click());
    expect(radio.checked).toBe(true);
    expect(radio.closest(".rz-setup-karte")?.classList.contains("an")).toBe(true);
  });
  it("without a change there is no warning", async () => {
    await toImports({ way: "none" });
    expect(g.text()).not.toContain("stays saved");
  });
});

describe("the first recipe", () => {
  const toFirst = async (over: Partial<SetupHost> = {}, app: Partial<AppProps> = {}) => {
    const h2 = host(over);
    await g.mount({ setup: h2, ...app });
    for (let i = 0; i < 3; i++) await g.click("Skip");
    return h2;
  };
  it("existing users are told how many recipes they have and still get the example", async () => {
    await toFirst();
    expect(g.text()).toContain("You already have 2 recipes.");
    expect(g.button("Add an example recipe")).toBeTruthy();
    expect(g.button("Go to my recipes")).toBeTruthy();
  });
  it("an empty folder offers to start with it", async () => {
    await toFirst({}, { recipes: [] });
    expect(g.text()).not.toContain("You already have");
    expect(g.button("Start with an empty folder")).toBeTruthy();
  });
  it("the closing page lists where to find what and links to the user guide", async () => {
    await toFirst();
    expect(g.text()).not.toContain("Where to find what");
    await g.click("Go to my recipes");
    expect(g.heading()).toBe("All set");
    expect(g.text()).toContain("Where to find what");
    expect(g.text()).toContain("Shopping list");
    expect(g.root.querySelector<HTMLAnchorElement>("a[href$='docs/user-guide.md']")?.textContent).toBe(
      "Read the user guide",
    );
  });
  const send = async (link: string) => {
    await act(() => {
      const box = g.root.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!;
      box.value = link;
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await g.click("Fetch");
  };
  it("Paste a link opens the import over the guide; a send comes back to the closing page with what happens next (#225)", async () => {
    const onImport = vi.fn(() => Promise.resolve({ ok: true, message: "On its way, arrives in a few minutes." }));
    const h2 = await toFirst({}, { onImport });
    await g.click("Paste a link");
    expect(g.root.querySelector('[role="dialog"]')).toBeTruthy();
    expect(g.root.querySelector(".rz-setup")).toBeTruthy();
    await send("https://example.org/soup");
    expect(onImport).toHaveBeenCalledWith("https://example.org/soup", undefined);
    expect(g.root.querySelector('[role="dialog"]')).toBeNull();
    expect(g.heading()).toBe("All set");
    expect(g.text()).toContain("On its way, arrives in a few minutes.");
    expect(h2.seen).not.toHaveBeenCalled();
    await g.click("Go to my recipes");
    expect(g.root.querySelector(".rz-setup")).toBeNull();
    expect(h2.seen).toHaveBeenCalledTimes(1);
  });
  it("closing the import without a send stays on the first recipe; a failed send keeps the dialog open", async () => {
    const onImport = vi.fn(() => Promise.resolve({ ok: false, message: "Page not reachable." }));
    const h2 = await toFirst({}, { onImport });
    await g.click("Paste a link");
    await send("https://example.org/soup");
    expect(g.root.querySelector('[role="dialog"]')?.textContent).toContain("Page not reachable.");
    expect(g.heading()).toBe("Your first recipe");
    await g.click("Close");
    // The guide hears of the closed dialog after the render (an effect), then frees its button.
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(g.root.querySelector('[role="dialog"]')).toBeNull();
    expect(g.heading()).toBe("Your first recipe");
    expect(g.button("Paste a link").hasAttribute("disabled")).toBe(false);
    expect(h2.seen).not.toHaveBeenCalled();
  });
  it("the example recipe is created, the closing page says so, and its main button opens the recipe (#218)", async () => {
    const h2 = await toFirst();
    await g.click("Add an example recipe");
    expect(h2.addExample).toHaveBeenCalledTimes(1);
    expect(g.heading()).toBe("All set");
    expect(g.text()).toContain("Example recipe added: Simple Tomato Soup");
    expect(h2.seen).not.toHaveBeenCalled();
    await g.click("Open the example recipe");
    expect(h2.seen).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector(".rz-setup")).toBeNull();
  });
  it("a failure stays on the step and says why", async () => {
    const h2 = await toFirst({
      addExample: vi.fn(() => Promise.resolve({ ok: false as const, message: "Disk full." })),
    });
    await g.click("Add an example recipe");
    expect(g.root.querySelector(".rz-setup-warnung")?.textContent).toBe("Disk full.");
    expect(g.root.querySelector(".rz-setup")).toBeTruthy();
    expect(h2.seen).not.toHaveBeenCalled();
  });
  it("Start with an empty folder, then Done closes the guide", async () => {
    const h2 = await toFirst({}, { recipes: [] });
    await g.click("Start with an empty folder");
    expect(g.heading()).toBe("All set");
    await g.click("Done");
    expect(g.root.querySelector(".rz-setup")).toBeNull();
    expect(h2.seen).toHaveBeenCalledTimes(1);
  });
});

describe("leaving the guide counts as seen, once", () => {
  it("Skip setup at any step", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.click("Next");
    await g.click("Skip setup");
    expect(h2.seen).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector(".rz-setup")).toBeNull();
  });
  it("going to another page", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    const shopping = [...g.root.querySelectorAll<HTMLElement>(".rz-nav-zeile")].find((e) =>
      e.textContent?.includes("Shopping list"),
    )!;
    await act(() => shopping.click());
    expect(h2.seen).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector(".rz-setup")).toBeNull();
  });
  it("the view closing while the guide is shown", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    expect(h2.seen).not.toHaveBeenCalled();
    await act(() => render(null, g.root));
    expect(h2.seen).toHaveBeenCalledTimes(1);
  });
  it("Esc leaves the guide", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await act(
      () =>
        void g.root
          .querySelector(".rz-app")!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })),
    );
    expect(h2.seen).toHaveBeenCalledTimes(1);
  });
  it("nothing is told while the guide stays open (also not when the settings change)", async () => {
    const h2 = host();
    await g.mount({ setup: h2, settings: fakeStore() });
    await g.mount({ setup: { ...h2, language: "de" } });
    expect(h2.seen).not.toHaveBeenCalled();
  });
});
