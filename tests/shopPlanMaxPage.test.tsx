// @vitest-environment jsdom
// The maximum of stores on the page "Shopping plan" (#675): the stepper writes the setting and the plan is worked out again at once, and the sentence above the plan when more stores are
// chosen by hand than the maximum, with its way out. Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { applyStoresEdit } from "../src/storesEdit";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();

const ITEMS = ["Milch", "Brot", "Mehl", "Eier", "Käse"];
const LIST = `# Shopping list\n\n${ITEMS.map((i) => `- [ ] ${i}`).join("\n")}\n`;
const STORES = ["Penny", "Kaufland", "Rewe", "Edeka", "Globus"];
// Every store is cheapest for exactly one item, so a plan with more stores is cheaper.
const rows = STORES.flatMap((s, si) =>
  ITEMS.map((it, ii) => `| ${s} | ${it} |  | ${ii === si ? 1 : 3} |  |  |  | 2026-11-20 | manual |`),
);
const NOTE = [
  "# Stores",
  "",
  ...STORES.flatMap((s, i) => [`## ${s}`, `- Distance: ${i + 1} km`, ""]),
  "## Prices",
  "",
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...rows,
  "",
].join("\n");
const pinned = (n: number) =>
  STORES.slice(0, n).reduce(
    (t, s, i) => applyStoresEdit(t, { kind: "pin", edit: { kind: "set", item: ITEMS[i], store: s } }, "en"),
    NOTE,
  );

/** A page whose maximum lives in a variable, like the plugin's settings: `onMaxStores` writes it, the page reads it at every drawing. */
function mount(stores: string, max: number) {
  const settings = { ...DEFAULTS, shopMaxStores: max, shopMinSaving: 0, shopKmCost: 0, shopStoreCost: 0 };
  const written: number[] = [];
  const onSheet = vi.fn();
  const Page = () =>
    h(ShopPlanPage, {
      shopping: LIST,
      stores,
      settings,
      ui: useShopPlanUi(),
      onMaxStores: (n: number) => {
        written.push(n);
        settings.shopMaxStores = n;
        return Promise.resolve();
      },
      onSheet,
      onStores: vi.fn(),
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
  return { written, onSheet };
}
const notice = () => g.root.querySelector(".rz-sp-max");
const stops = () => g.root.querySelectorAll(".rz-sp-laden").length;
const value = () => g.root.querySelector(".rz-sp-max-wahl .rz-vorzurueck-wert")?.textContent;
const click = async (el: Element | null | undefined) => {
  await act(async () => {
    (el as HTMLElement).click();
    await Promise.resolve();
  });
};
const buttonOf = (root: Element | null, word: RegExp) =>
  [...(root?.querySelectorAll("button") ?? [])].find((b) => word.test(b.textContent ?? ""));
const open = () => click(g.root.querySelector(".rz-sp-optionen > summary"));

describe("the maximum on the plan page", () => {
  it("shows the setting beside the kinds of plan, and a tap writes it and works the plan out again", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 2);
    await open();
    expect(value()).toBe("2 stores");
    expect(stops()).toBeLessThanOrEqual(2);
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    expect(written).toEqual([3]);
    expect(value()).toBe("3 stores");
    expect(g.root.querySelector(".rz-segment")?.textContent).toContain("at most 3 stores");
    expect(stops()).toBeGreaterThan(2);
  });

  it("does not go below 1 or above 4: the arrow at the end does nothing", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 4);
    await open();
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    expect(written).toEqual([]);
    expect(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]')?.getAttribute("aria-disabled")).toBe(
      "true",
    );
  });
});

describe("more stores chosen by hand than the maximum", () => {
  it("says so and offers to raise the maximum; the plan still visits the chosen stores", async () => {
    setLanguage("en");
    const { written } = mount(pinned(4), 3);
    expect(notice()?.textContent).toContain("You chose items at 4 stores, your maximum is 3");
    expect(stops()).toBe(4);
    await click(buttonOf(notice(), /Raise the maximum to 4/));
    expect(written).toEqual([4]);
    expect(notice()).toBeNull();
    expect(stops()).toBe(4);
  });

  it("says nothing when the chosen stores fit the maximum", () => {
    setLanguage("en");
    mount(pinned(3), 3);
    expect(notice()).toBeNull();
    expect(stops()).toBeLessThanOrEqual(3);
  });

  it("with more chosen stores than any maximum allows: no raise, the way to take a choice back", async () => {
    setLanguage("en");
    const { written, onSheet } = mount(pinned(5), 4);
    const n = notice();
    expect(n?.textContent).toContain("5 stores");
    expect(n?.textContent).toContain("no more than 4 stores");
    expect(buttonOf(n, /Raise/)).toBeUndefined();
    expect(stops()).toBe(5);
    await click(buttonOf(n, /Open a chosen item/));
    expect(onSheet).toHaveBeenCalledWith(expect.objectContaining({ item: 0 }));
    expect(written).toEqual([]);
  });

  it("speaks German, and the sentence is a status for a screen reader", () => {
    setLanguage("de");
    mount(pinned(4), 3);
    expect(notice()?.textContent).toContain("Du hast Artikel bei 4 Läden gewählt, dein Maximum ist 3.");
    expect(notice()?.getAttribute("role")).toBe("status");
    expect(buttonOf(notice(), /Maximum auf 4 erhöhen/)).toBeDefined();
  });
});
