// @vitest-environment jsdom
// The page "Shopping plan" (#238): plan per store with subtotals and total, the switch to chosen stores, the empty states and the writes it
// does not do. Self-written notes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();

const LIST = "# Shopping list\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n";
const STORES = `# Stores

## Lidl
- Distance: 2 km

## Aldi
- Distance: 3 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Aldi | Milch |  | 0.99 | 1 l |  |  |  | manual |
| Lidl | Milch |  | 1.40 | 1 l |  |  |  | manual |
| Lidl | Mehl |  | 1.19 | 1 kg |  |  |  | manual |
`;

const mount = (shopping: string, stores: string, over: Partial<typeof DEFAULTS> = {}) => {
  const onStores = vi.fn();
  const settings = { ...DEFAULTS, shopStoreCost: 0, shopKmCost: 0, ...over };
  const Page = () =>
    h(ShopPlanPage, { shopping, stores, settings, ui: useShopPlanUi(), onStores, onBack: () => undefined });
  void act(() => render(h(Page, {}), g.root));
  return onStores;
};
const text = () => g.root.textContent ?? "";
const click = (el: Element | null | undefined) =>
  act(() => {
    (el as HTMLElement).click();
  });

describe("page Shopping plan", () => {
  it("shows a section per store with its items, subtotal, total and the item without a price", () => {
    mount(LIST, STORES);
    const sections = [...g.root.querySelectorAll(".rz-sp-laden")].map((s) => s.textContent);
    expect(sections).toHaveLength(2);
    expect(text()).toContain("Buy at Aldi");
    expect(text()).toContain("Buy at Lidl");
    expect(text()).toContain("Total €2.18");
    expect(text()).toContain("without 1 item that is not in this plan");
    expect(g.root.querySelector(".rz-sp-fehlt")?.textContent).toContain("Kaviar: no price yet");
  });

  it("switches to the chosen stores and plans only with them", async () => {
    mount(LIST, STORES);
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    const boxes = g.root.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    expect(boxes).toHaveLength(2);
    await click([...boxes].find((b) => b.parentElement?.textContent === "Aldi"));
    expect(text()).not.toContain("Buy at Aldi");
    expect(text()).toContain("Buy at Lidl");
    expect(text()).toContain("Total €2.59");
  });

  it("names the number of stores in the mode label from the settings", () => {
    mount(LIST, STORES, { shopMaxStores: 2 });
    expect(text()).toContain("Best plan (at most 2 stores)");
  });

  it("explains an empty Stores note and leads to Stores & prices", async () => {
    const onStores = mount(LIST, "");
    expect(text()).toContain("No stores yet");
    await click(g.root.querySelector(".rz-leer button"));
    expect(onStores).toHaveBeenCalledOnce();
  });

  it("explains missing prices, and an empty list without a link", () => {
    mount(LIST, "## Lidl\n- Distance: 1 km\n");
    expect(text()).toContain("No prices yet. Better Cooking will fetch them itself soon");
    expect(text()).not.toMatch(/Enter what costs/);
    mount("", STORES);
    expect(text()).toContain("Nothing open on your shopping list");
    expect(g.root.querySelector(".rz-leer button")).toBeNull();
  });
});

describe("page Shopping plan, empty texts", () => {
  afterEach(() => setLanguage("en"));
  it("says the prices will be fetched when nothing on the list has a usable price", () => {
    mount("- [ ] Kaviar\n", STORES);
    expect(text()).toContain("Nothing on your list has a usable price today. Possible reasons:");
    expect(text()).toContain("app-only prices switched off");
    expect(text()).not.toMatch(/fetched prices|Enter prices that fit/);
  });
  it("has German texts for no stores, no prices and no match", () => {
    setLanguage("de");
    mount(LIST, "");
    expect(text()).toContain("Noch keine Läden. Trag auf „Läden & Preise“ die Läden ein");
    mount(LIST, "## Lidl\n- Distance: 1 km\n");
    expect(text()).toContain("Noch keine Preise. Bald holt Better Cooking sie selbst");
    mount("- [ ] Kaviar\n", STORES);
    expect(text()).toContain("Mögliche Gründe: kein Preis, nur abgelaufene Angebote");
    expect(text()).not.toContain("Preisabruf");
  });
});

describe("page Shopping plan, notes", () => {
  it("says nothing about distances when no store has one", () => {
    mount(LIST, STORES.replace(/- Distance: \d km\n/g, ""));
    expect(text()).not.toContain("No distances");
    expect(text()).toContain("Total");
  });

  it("says which distances are missing, what is cheaper elsewhere and asks for a store when none is picked", async () => {
    mount(LIST, STORES.replace("- Distance: 3 km\n", ""));
    expect(text()).toContain("Trip not counted: no distance is noted for Aldi");
    expect(text()).toContain('"- Distance:" line');
    expect(text()).not.toContain("No distances");
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    const lidl = [...g.root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].find(
      (b) => b.parentElement?.textContent === "Lidl",
    );
    await click(lidl);
    expect(text()).toContain("Mehl: cheapest elsewhere: €1.19 at Lidl");
    await click(g.root.querySelector("input[type=checkbox]:checked"));
    expect(text()).toContain("Pick at least one store.");
    expect(g.root.querySelector(".rz-sp-laden")).toBeNull();
    expect(g.root.querySelector(".rz-sp-gesamt")).toBeNull();
  });
});

describe("page Shopping plan, nothing to compare", () => {
  it("says so, with the link, when nothing on the list has a price that fits", async () => {
    const onStores = mount("- [ ] Kaviar\n- [ ] 3 Zitronen\n", STORES);
    expect(text()).toContain("Nothing on your list has a usable price today");
    expect(g.root.querySelector(".rz-sp-gesamt")).toBeNull();
    await click(g.root.querySelector(".rz-leer button"));
    expect(onStores).toHaveBeenCalledOnce();
  });

  it("keeps the mode and the ticked stores in the state the App holds", async () => {
    let ui!: ReturnType<typeof useShopPlanUi>;
    const Page = () => {
      ui = useShopPlanUi();
      return h(ShopPlanPage, {
        shopping: LIST,
        stores: STORES,
        settings: DEFAULTS,
        ui,
        onStores: () => undefined,
        onBack: () => undefined,
      });
    };
    await act(() => render(h(Page, {}), g.root));
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    await click(g.root.querySelector("input[type=checkbox]"));
    expect(ui.mode).toBe("chosen");
    expect(ui.picked).toEqual(["aldi"]);
  });
});
