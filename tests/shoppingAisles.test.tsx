// @vitest-environment jsdom
// The shopping list page by category (#233): a switch (off by default, remembered per device), the open rows of each
// section under headings in the order of the walk through the store, and ticking and removing work as before.
// Self-written lists.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShoppingPage } from "../src/ui/shoppingPage";
import { useState } from "preact/hooks";
import { applyShoppingEdit, type ShoppingEdit } from "../src/shoppingEdit";
import { useShoppingUi, readAisleSwitch } from "../src/ui/shoppingUi";
import type { LocalStore } from "../src/localStore";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();

const PLAIN = `# Shopping list

- [ ] 500 g Spaghetti
- [ ] 3 Äpfel
- [ ] 1 l Milch
- [x] 1 Brot
- [ ] 2 Brötchen
- [ ] Spülmittel
- [ ] 1 Zeitschrift
`;
const STORES = `# Shopping list

- [ ] 1 l Milch
- [ ] 2 Äpfel

## Market

- [ ] 250 g Butter
- [ ] 500 g Tomaten
- [ ] 1 Brot
- [ ] 1 Gurke

## Drugstore

- [ ] Shampoo
`;

const store = (initial: unknown = null) => {
  const s = { value: initial, save: vi.fn((v: unknown) => void (s.value = v)) };
  return { s, api: { load: () => s.value, save: s.save } as LocalStore };
};

function Page(p: { text: string; store?: LocalStore; onEdit?: (e: unknown) => Promise<boolean> }) {
  const ui = useShoppingUi(p.store);
  return h(ShoppingPage, {
    text: p.text,
    ui,
    onEdit: (p.onEdit ?? (() => Promise.resolve(true))) as never,
    onOpenNote: () => undefined,
    onBack: () => undefined,
  });
}
const mount = (p: Parameters<typeof Page>[0]) => act(() => render(h(Page, p), g.root));
const headings = (sel = ".rz-ek-regal-titel") => [...g.root.querySelectorAll(sel)].map((e) => e.textContent);
function Stateful(p: { text: string }) {
  const [text, setText] = useState(p.text);
  return h(Page, {
    text,
    onEdit: (e: unknown) => {
      const next = applyShoppingEdit(text, e as ShoppingEdit, "Shopping list", [], "en");
      setText(next);
      return Promise.resolve(next !== text);
    },
  });
}
const names = (scope: ParentNode) => [...scope.querySelectorAll(".rz-ek-name")].map((e) => e.textContent);
const toggle = () => g.click("By category");

describe("shopping list by category", () => {
  it("is off by default and the page is as before", async () => {
    await mount({ text: PLAIN });
    expect(headings()).toEqual([]);
    expect(names(g.root.querySelector(".rz-ek-gruppe")!)).toEqual([
      "Spaghetti",
      "Äpfel",
      "Milch",
      "Brötchen",
      "Spülmittel",
      "Zeitschrift",
    ]);
    expect(g.button("By category").getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the open rows under headings in the order of the walk, with the other items last", async () => {
    await mount({ text: PLAIN });
    await toggle();
    expect(g.button("By category").getAttribute("aria-pressed")).toBe("true");
    expect(headings()).toEqual([
      "Produce",
      "Bread & bakery",
      "Dairy & chilled",
      "Dry goods & baking",
      "Household",
      "More",
    ]);
    const sections = [...g.root.querySelectorAll(".rz-ek-regal")];
    expect(sections.map((s) => names(s))).toEqual([
      ["Äpfel"],
      ["Brötchen"],
      ["Milch"],
      ["Spaghetti"],
      ["Spülmittel"],
      ["Zeitschrift"],
    ]);
  });

  it("leaves checked rows where they are shown today, in the done part", async () => {
    await mount({ text: PLAIN });
    await toggle();
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Done (1)");
    expect(g.root.querySelectorAll(".rz-ek-regal .erledigt")).toHaveLength(0);
    await g.click("Done (1)");
    expect(names(g.root.querySelector(".rz-ek-erledigt")!)).toEqual(["Brot"]);
  });

  it("groups inside each section of a store separately and keeps the section headings", async () => {
    await mount({ text: STORES });
    await toggle();
    const sections = [...g.root.querySelectorAll(".rz-ek-gruppe:not(.rz-ek-erledigt)")];
    expect(sections.map((s) => s.querySelector(".rz-raster-titel")?.textContent ?? null)).toEqual([
      "Other",
      "Market",
      "Drugstore",
    ]);
    expect(sections.map((s) => [...s.querySelectorAll(".rz-ek-regal-titel")].map((e) => e.textContent))).toEqual([
      ["Produce", "Dairy & chilled"],
      ["Produce", "Bread & bakery", "Dairy & chilled"],
      ["Household"],
    ]);
    expect(names(sections[1])).toEqual(["Tomaten", "Gurke", "Brot", "Butter"]);
  });

  it("makes the headings real headings one level below the section heading", async () => {
    await mount({ text: STORES });
    await toggle();
    expect(g.root.querySelectorAll("h3.rz-ek-regal-titel").length).toBe(6);
  });

  it("uses the page level for the headings when no section has a name", async () => {
    await mount({ text: PLAIN });
    await toggle();
    expect(g.root.querySelectorAll("h2.rz-ek-regal-titel").length).toBe(6);
  });

  it("ticks and removes exactly the row that was clicked, as before", async () => {
    const onEdit = vi.fn(() => Promise.resolve(true));
    await mount({ text: PLAIN, onEdit });
    await toggle();
    const milk = [...g.root.querySelectorAll<HTMLElement>(".rz-ek-zeile")].find((r) =>
      r.textContent?.includes("Milch"),
    )!;
    await act(() => milk.querySelector<HTMLElement>(".rz-ek-haken")!.click());
    expect(onEdit).toHaveBeenCalledWith({ kind: "check", checked: true, raw: "- [ ] 1 l Milch", nth: 0 });
    await act(() => milk.querySelector<HTMLElement>(".rz-ek-text")!.click());
    await act(() =>
      [...milk.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Remove item")!.click(),
    );
    expect(onEdit).toHaveBeenLastCalledWith({ kind: "remove", raw: "- [ ] 1 l Milch", nth: 0 });
  });

  it("moves the focus to the next row as shown, not as written, after ticking or removing", async () => {
    await act(() => render(h(Stateful, { text: PLAIN }), g.root));
    await toggle();
    const row = (label: string) =>
      [...g.root.querySelectorAll<HTMLElement>(".rz-ek-zeile")].find(
        (r) => r.querySelector(".rz-ek-name")?.textContent === label,
      )!;
    // Shown: Äpfel, Brötchen, Milch, Spaghetti ...; written: Spaghetti, Äpfel, Milch, Brötchen ...
    await act(async () => {
      row("Milch").querySelector<HTMLElement>(".rz-ek-haken")!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(document.activeElement?.closest(".rz-ek-zeile")?.querySelector(".rz-ek-name")?.textContent).toBe(
      "Spaghetti",
    );
  });

  it("does not change the note: only the view differs", async () => {
    const onEdit = vi.fn(() => Promise.resolve(true));
    await mount({ text: PLAIN, onEdit });
    await toggle();
    await toggle();
    expect(onEdit).not.toHaveBeenCalled();
    expect(headings()).toEqual([]);
  });

  it("remembers the switch on the device and starts with it", async () => {
    const { s, api } = store();
    await mount({ text: PLAIN, store: api });
    await toggle();
    expect(s.save).toHaveBeenLastCalledWith(true);
    await toggle();
    expect(s.save).toHaveBeenLastCalledWith(false);
    await toggle();
    render(null, g.root);
    await mount({ text: PLAIN, store: api });
    expect(headings().length).toBeGreaterThan(0);
  });

  it("works when the store fails", async () => {
    const broken: LocalStore = {
      load: () => {
        throw new Error("no storage");
      },
      save: () => {
        throw new Error("no storage");
      },
    };
    await mount({ text: PLAIN, store: broken });
    expect(headings()).toEqual([]);
    await toggle();
    expect(headings().length).toBeGreaterThan(0);
  });

  it("is German in German, and offers no switch on an empty or finished list", async () => {
    setLanguage("de");
    await mount({ text: PLAIN });
    await g.click("Nach Kategorie");
    expect(headings()).toContain("Obst & Gemüse");
    expect(headings()).toContain("Kühlregal");
    await mount({ text: "# Einkaufsliste\n\n- [x] Brot\n" });
    expect(g.root.querySelector(".rz-ek-regalschalter")).toBeNull();
    await mount({ text: "" });
    expect(g.root.querySelector(".rz-ek-regalschalter")).toBeNull();
  });
});

describe("readAisleSwitch", () => {
  it("counts only an explicit on", () => {
    expect(readAisleSwitch(undefined)).toBe(false);
    expect(readAisleSwitch(store(null).api)).toBe(false);
    expect(readAisleSwitch(store("yes").api)).toBe(false);
    expect(readAisleSwitch(store(false).api)).toBe(false);
    expect(readAisleSwitch(store(true).api)).toBe(true);
  });
});
