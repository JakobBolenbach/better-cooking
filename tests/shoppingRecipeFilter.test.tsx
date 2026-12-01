// @vitest-environment jsdom
// The recipe chips of the shopping list page (#248): a tap on a chip shows only that recipe's lines (a merged line for
// each of its recipes), the chip has its own X button for the question about removing, and the filter is view only.
// Self-written lists.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { ShoppingPage } from "../src/ui/shoppingPage";
import { applyShoppingEdit, type ShoppingEdit } from "../src/shoppingEdit";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();

const NOTE = `# Shopping list

- [ ] 500 g Mehl · Banana Bread, Pizza
- [ ] 3 Bananen · Banana Bread
- [ ] 1 Hefe · Pizza
- [x] 2 Eier · Banana Bread
- [ ] Spülmittel
`;

function Page(p: { text: string; onEdit?: (e: unknown) => Promise<boolean> }) {
  const ui = useShoppingUi();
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
const mount = (text = NOTE, onEdit?: (e: unknown) => Promise<boolean>) =>
  act(() => render(h(Page, { text, onEdit }), g.root));
const names = () => [...g.root.querySelectorAll(".rz-ek-name")].map((e) => e.textContent);
const chip = (name: string) => g.button(name);
const cross = (name: string) => g.root.querySelector<HTMLElement>(`button[data-recipe="${name}"]`)!;
const tap = (el: HTMLElement) => act(() => el.click());

describe("filtering the shopping list by a recipe chip", () => {
  it("shows all lines at first, no chip pressed and no note about a filter", async () => {
    await mount();
    expect(names()).toEqual(["Bananen", "Mehl", "Hefe", "Spülmittel"]);
    expect(chip("Pizza").getAttribute("aria-pressed")).toBe("false");
    expect(g.root.querySelector(".rz-ek-filter")).toBeNull();
  });

  it("shows only the lines of the tapped recipe, a merged line for each recipe, and hides own items", async () => {
    await mount();
    await tap(chip("Pizza"));
    expect(names()).toEqual(["Mehl", "Hefe"]);
    expect(chip("Pizza").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Banana Bread").getAttribute("aria-pressed")).toBe("false");
    await tap(chip("Banana Bread"));
    expect(names()).toEqual(["Bananen", "Mehl"]);
    expect(chip("Pizza").getAttribute("aria-pressed")).toBe("false");
  });

  it("says what is shown, and tapping the chip again or Show all shows everything", async () => {
    await mount();
    await tap(chip("Pizza"));
    expect(g.root.querySelector(".rz-ek-filter")?.textContent).toContain("Showing only: Pizza");
    await tap(chip("Pizza"));
    expect(names()).toHaveLength(4);
    expect(g.root.querySelector(".rz-ek-filter")).toBeNull();
    await tap(chip("Pizza"));
    await g.click("Show all");
    expect(names()).toHaveLength(4);
    expect(chip("Pizza").getAttribute("aria-pressed")).toBe("false");
  });

  it("applies in every sort mode", async () => {
    await mount();
    await tap(chip("Banana Bread"));
    await g.click("Z–A");
    expect(names()).toEqual(["Mehl", "Bananen"]);
    await g.click("A–Z");
    expect(names()).toEqual(["Bananen", "Mehl"]);
  });

  it("filters the done part as well", async () => {
    await mount();
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Done (1)");
    await tap(chip("Pizza"));
    expect(g.root.querySelector(".rz-ek-erledigt")).toBeNull();
    await tap(chip("Banana Bread"));
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Done (1)");
  });

  it("writes nothing", async () => {
    const onEdit = vi.fn(() => Promise.resolve(true));
    await mount(NOTE, onEdit);
    await tap(chip("Pizza"));
    await tap(chip("Pizza"));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("moves the focus along the rows shown after ticking one", async () => {
    await act(() => render(h(Stateful, { text: NOTE }), g.root));
    await g.click("Z–A");
    await tap(chip("Banana Bread"));
    await act(async () => {
      g.root.querySelector<HTMLElement>(".rz-ek-haken")!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    // Shown Z–A: Mehl, Bananen. Mehl ticked: the next line shown is Bananen (unfiltered it would be Hefe).
    expect(document.activeElement?.closest(".rz-ek-zeile")?.querySelector(".rz-ek-name")?.textContent).toBe("Bananen");
  });

  it("announces the open lines that are shown", async () => {
    await act(() => render(h(Stateful, { text: NOTE }), g.root));
    await tap(chip("Pizza"));
    await act(async () => {
      g.root.querySelector<HTMLElement>(".rz-ek-haken")!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector('[role="status"]')?.textContent).toContain("1 open");
  });

  it("hides Remove done items while filtering, because it would remove lines that are not shown", async () => {
    await mount();
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Remove done items");
    await tap(chip("Banana Bread"));
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Done (1)");
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).not.toContain("Remove done items");
  });

  it("keeps filtering when the last open line of the recipe is ticked, with the way back", async () => {
    await act(() => render(h(Stateful, { text: NOTE }), g.root));
    await tap(chip("Banana Bread"));
    for (let i = 0; i < 2; i++)
      await act(async () => {
        g.root.querySelector<HTMLElement>(".rz-ek-haken")!.click();
        await new Promise((r) => setTimeout(r, 0));
      });
    expect(names()).toEqual([]);
    expect(g.root.querySelector(".rz-ek-fertig")?.textContent).toContain("All of Banana Bread done");
    expect(g.root.querySelector('[role="status"]')?.textContent).toContain("all of Banana Bread done");
    expect(g.root.querySelector(".rz-ek-filter")?.textContent).toContain("Showing only: Banana Bread");
    expect(g.root.querySelector(".rz-ek-erledigt")?.textContent).toContain("Done (3)");
    await g.click("Show all");
    expect(names()).toEqual(["Hefe", "Spülmittel"]);
    // The chip is gone: the focus goes to the page title.
    expect(document.activeElement?.tagName).toBe("H1");
  });

  it("ends when the page is left", async () => {
    function Switch() {
      const ui = useShoppingUi();
      const [on, setOn] = useState(true);
      return h("div", {}, [
        h("button", { key: "t", type: "button", onClick: () => setOn(!on) }, "toggle"),
        on &&
          h(ShoppingPage, {
            key: "p",
            text: NOTE,
            ui,
            onEdit: () => Promise.resolve(true),
            onOpenNote: () => undefined,
            onStores: () => undefined,
            onPlan: () => undefined,
            onBack: () => undefined,
          }),
      ]);
    }
    await act(() => render(h(Switch, {}), g.root));
    await tap(chip("Pizza"));
    expect(names()).toHaveLength(2);
    await g.click("toggle");
    await g.click("toggle");
    expect(names()).toHaveLength(4);
    expect(g.root.querySelector(".rz-ek-filter")).toBeNull();
  });

  it("ends when an item is added by hand, so it can be seen", async () => {
    await act(() => render(h(Stateful, { text: NOTE }), g.root));
    await tap(chip("Pizza"));
    const input = g.root.querySelector<HTMLInputElement>(".rz-ek-neu input")!;
    await act(() => {
      input.value = "2 Zwiebeln";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      g.root.querySelector<HTMLElement>('.rz-ek-neu button[type="submit"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector(".rz-ek-filter")).toBeNull();
    expect(names()).toContain("Zwiebeln");
  });

  it("puts the focus back on the chip after Show all", async () => {
    await mount();
    await tap(chip("Pizza"));
    await g.click("Show all");
    expect(document.activeElement).toBe(chip("Pizza"));
  });

  it("clears the filter when the recipe's items are removed", async () => {
    await act(() => render(h(Stateful, { text: NOTE }), g.root));
    await tap(chip("Pizza"));
    await tap(cross("Pizza"));
    await g.click("Remove");
    expect(g.root.querySelector(".rz-ek-filter")).toBeNull();
    expect(names()).toEqual(["Bananen", "Mehl", "Spülmittel"]);
  });
});

describe("the X of a recipe chip", () => {
  it("is its own button with its own name, after the chip in the focus order", async () => {
    await mount();
    expect(cross("Pizza").getAttribute("aria-label")).toBe("Remove ingredients of Pizza");
    expect(chip("Pizza").contains(cross("Pizza"))).toBe(false);
    const order = [...g.root.querySelectorAll<HTMLElement>(".rz-ek-chips button")].map(
      (b) => b.dataset.recipe ?? b.textContent,
    );
    expect(order).toEqual(["Banana Bread", "Banana Bread", "Pizza", "Pizza"]);
  });

  it("opens the question without filtering, and cancel keeps everything and focuses the X again", async () => {
    await mount();
    await tap(cross("Pizza"));
    expect(g.root.querySelector("#rz-ek-frage")?.textContent).toContain("Pizza");
    expect(names()).toHaveLength(4);
    expect(cross("Pizza").getAttribute("aria-expanded")).toBe("true");
    await g.click("Cancel");
    expect(g.root.querySelector("#rz-ek-frage")).toBeNull();
    expect(document.activeElement).toBe(cross("Pizza"));
  });

  it("removes the recipe's items after the question is confirmed", async () => {
    const onEdit = vi.fn(() => Promise.resolve(true));
    await mount(NOTE, onEdit);
    await tap(cross("Pizza"));
    await g.click("Remove");
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ kind: "removeRecipe", recipe: "Pizza" }));
  });

  it("sits in a named group of chips", async () => {
    await mount();
    expect(g.root.querySelector('[role="group"][aria-label="Show only one recipe"] .rz-ek-chips')).not.toBeNull();
  });

  it("has a German name", async () => {
    setLanguage("de");
    await mount();
    expect(cross("Pizza").getAttribute("aria-label")).toBe("Zutaten von Pizza entfernen");
    await tap(chip("Pizza"));
    expect(g.root.querySelector(".rz-ek-filter")?.textContent).toContain("Nur angezeigt: Pizza");
    expect(g.button("Alle zeigen")).toBeTruthy();
  });
});
