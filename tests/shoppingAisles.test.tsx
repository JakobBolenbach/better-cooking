// @vitest-environment jsdom
// The shopping list page by category (#233, #247): a sort control (category by default, A to Z, Z to A, remembered per device), the open rows of each
// section under headings in the order of the walk through the store, and ticking and removing work as before.
// Self-written lists.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShoppingPage } from "../src/ui/shoppingPage";
import { useState } from "preact/hooks";
import { applyShoppingEdit, type ShoppingEdit } from "../src/shoppingEdit";
import { useShoppingUi, readShoppingSort } from "../src/ui/shoppingUi";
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
    onStores: () => undefined,
    onPlan: () => undefined,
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
const AZ = ["Äpfel", "Brötchen", "Milch", "Spaghetti", "Spülmittel", "Zeitschrift"];
const choose = (label: string) => g.click(label);
const pressed = () =>
  [...g.root.querySelectorAll(".rz-ek-sortschalter button[aria-pressed=true]")].map((b) => b.textContent);

describe("shopping list by category", () => {
  it("starts by category and offers the three choices", async () => {
    await mount({ text: PLAIN });
    expect(headings().length).toBeGreaterThan(0);
    expect(pressed()).toEqual(["By category"]);
    expect([...g.root.querySelectorAll(".rz-ek-sortschalter button")].map((b) => b.textContent)).toEqual([
      "By category",
      "A–Z",
      "Z–A",
    ]);
    expect(g.root.querySelector(".rz-ek-sortschalter")?.getAttribute("aria-label")).toBe("Sort");
  });

  it("shows A to Z and Z to A as flat sorted lists without headings", async () => {
    await mount({ text: PLAIN });
    await choose("A–Z");
    expect(headings()).toEqual([]);
    expect(pressed()).toEqual(["A–Z"]);
    expect(names(g.root.querySelector(".rz-ek-gruppe")!)).toEqual(AZ);
    await choose("Z–A");
    expect(pressed()).toEqual(["Z–A"]);
    expect(names(g.root.querySelector(".rz-ek-gruppe")!)).toEqual([...AZ].reverse());
    await choose("By category");
    expect(headings().length).toBeGreaterThan(0);
  });

  it("sorts each store section on its own and leaves the done part alone", async () => {
    await mount({ text: STORES });
    await choose("A–Z");
    const sections = [...g.root.querySelectorAll(".rz-ek-gruppe:not(.rz-ek-erledigt)")];
    expect(sections.map((s) => names(s))).toEqual([
      ["Äpfel", "Milch"],
      ["Brot", "Butter", "Gurke", "Tomaten"],
      ["Shampoo"],
    ]);
    await mount({ text: PLAIN });
    await choose("Z–A");
    await g.click("Done (1)");
    expect(names(g.root.querySelector(".rz-ek-erledigt")!)).toEqual(["Brot"]);
  });

  it("shows the open rows under headings in the order of the walk, with the other items last", async () => {
    await mount({ text: PLAIN });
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
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Done (1)");
    expect(g.root.querySelectorAll(".rz-ek-regal .erledigt")).toHaveLength(0);
    await g.click("Done (1)");
    expect(names(g.root.querySelector(".rz-ek-erledigt")!)).toEqual(["Brot"]);
  });

  it("groups inside each section of a store separately and keeps the section headings", async () => {
    await mount({ text: STORES });
    const sections = [...g.root.querySelectorAll(".rz-ek-gruppe:not(.rz-ek-erledigt)")];
    expect(sections.map((s) => s.querySelector(".rz-raster-titel")?.textContent ?? null)).toEqual([
      null,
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
    expect(g.root.querySelectorAll("h3.rz-ek-regal-titel").length).toBe(4);
    expect(g.root.querySelectorAll("h2.rz-ek-regal-titel").length).toBe(2);
  });

  it("shows no 'Other' heading for the items above the first section (#266)", async () => {
    await mount({ text: STORES });
    const first = g.root.querySelector(".rz-ek-gruppe:not(.rz-ek-erledigt)")!;
    expect(first.querySelector(".rz-raster-titel")).toBeNull();
    expect(g.root.textContent).not.toContain("Other");
  });

  it("uses the page level for the headings when no section has a name", async () => {
    await mount({ text: PLAIN });
    expect(g.root.querySelectorAll("h2.rz-ek-regal-titel").length).toBe(6);
  });

  it("ticks and removes exactly the row that was clicked, as before", async () => {
    const onEdit = vi.fn(() => Promise.resolve(true));
    await mount({ text: PLAIN, onEdit });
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

  it("moves the focus to the row after the ticked one in each order", async () => {
    const LIST = "# Shopping list\n\n- [ ] Zwiebeln\n- [ ] Milch\n- [ ] Apfel\n- [ ] Brot\n- [ ] Butter\n";
    // Shown by category: Zwiebeln, Apfel, Brot, Milch, Butter; A–Z: Apfel, Brot, Butter, Milch, Zwiebeln;
    // Z–A: Zwiebeln, Milch, Butter, Brot, Apfel. After Brot: Milch, Butter, Apfel.
    for (const [mode, next] of [
      ["By category", "Milch"],
      ["A–Z", "Butter"],
      ["Z–A", "Apfel"],
    ]) {
      render(null, g.root);
      await act(() => render(h(Stateful, { text: LIST }), g.root));
      await choose(mode);
      const brot = [...g.root.querySelectorAll<HTMLElement>(".rz-ek-zeile")].find(
        (r) => r.querySelector(".rz-ek-name")?.textContent === "Brot",
      )!;
      await act(async () => {
        brot.querySelector<HTMLElement>(".rz-ek-haken")!.click();
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(document.activeElement?.closest(".rz-ek-zeile")?.querySelector(".rz-ek-name")?.textContent).toBe(next);
    }
  });

  it("leaves several done rows in the order of the note under A to Z and Z to A", async () => {
    const text = "# Shopping list\n\n- [ ] Milch\n- [x] Zwiebeln\n- [x] Brot\n- [x] Mehl\n";
    for (const mode of ["By category", "A–Z", "Z–A"]) {
      render(null, g.root);
      await mount({ text });
      await choose(mode);
      await g.click("Done (3)");
      expect(names(g.root.querySelector(".rz-ek-erledigt")!)).toEqual(["Zwiebeln", "Brot", "Mehl"]);
    }
  });

  it("spells the sort names out for screen readers and labels the group visibly", async () => {
    await mount({ text: PLAIN });
    const chips = [...g.root.querySelectorAll(".rz-ek-sortschalter button")];
    expect(chips.map((b) => b.getAttribute("aria-label"))).toEqual(["By category", "A to Z", "Z to A"]);
    expect(g.root.querySelector(".rz-ek-sortschalter .rz-ek-fuer")?.textContent).toBe("Sort:");
    setLanguage("de");
    await mount({ text: PLAIN });
    expect(g.root.querySelector(".rz-ek-sortschalter .rz-ek-fuer")?.textContent).toBe("Sortieren:");
    expect([...g.root.querySelectorAll(".rz-ek-sortschalter button")].map((b) => b.getAttribute("aria-label"))).toEqual(
      ["Nach Kategorie", "A bis Z", "Z bis A"],
    );
  });

  it("does not change the note: only the view differs", async () => {
    const onEdit = vi.fn(() => Promise.resolve(true));
    await mount({ text: PLAIN, onEdit });
    await choose("A–Z");
    await choose("By category");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("remembers the choice on the device and starts with it", async () => {
    const { s, api } = store();
    await mount({ text: PLAIN, store: api });
    await choose("A–Z");
    expect(s.save).toHaveBeenLastCalledWith("az");
    await choose("Z–A");
    expect(s.save).toHaveBeenLastCalledWith("za");
    render(null, g.root);
    await mount({ text: PLAIN, store: api });
    expect(pressed()).toEqual(["Z–A"]);
    await choose("By category");
    expect(s.save).toHaveBeenLastCalledWith("aisle");
  });

  it("starts by category after an update from the old switch, on or off", async () => {
    for (const old of [true, false, "broken"]) {
      await mount({ text: PLAIN, store: store(old).api });
      expect(pressed()).toEqual(["By category"]);
    }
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
    expect(pressed()).toEqual(["By category"]);
    await choose("A–Z");
    expect(names(g.root.querySelector(".rz-ek-gruppe")!)).toEqual(AZ);
  });

  it("is German in German, and offers no sort control on an empty or finished list", async () => {
    setLanguage("de");
    await mount({ text: PLAIN });
    expect(headings()).toContain("Obst & Gemüse");
    expect(headings()).toContain("Kühlregal");
    expect(g.root.querySelector(".rz-ek-sortschalter")?.getAttribute("aria-label")).toBe("Sortieren");
    await g.click("Z–A");
    expect(headings()).toEqual([]);
    await mount({ text: "# Einkaufsliste\n\n- [x] Brot\n" });
    expect(g.root.querySelector(".rz-ek-sortschalter")).toBeNull();
    await mount({ text: "" });
    expect(g.root.querySelector(".rz-ek-sortschalter")).toBeNull();
  });
});

describe("readShoppingSort", () => {
  it("reads the mode, and everything else as category", () => {
    expect(readShoppingSort(store("az").api)).toBe("az");
    expect(readShoppingSort(store("za").api)).toBe("za");
    expect(readShoppingSort(store("aisle").api)).toBe("aisle");
    expect(readShoppingSort(undefined)).toBe("aisle");
    for (const v of [null, "yes", false, true, 3]) expect(readShoppingSort(store(v).api)).toBe("aisle");
    const broken: LocalStore = {
      load: () => {
        throw new Error("no storage");
      },
      save: () => undefined,
    };
    expect(readShoppingSort(broken)).toBe("aisle");
  });
});
