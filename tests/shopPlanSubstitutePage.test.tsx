// @vitest-environment jsdom
// An item that only a substitute product of a store outside the plan prices, on the page "Shopping plan" (ADR 0016, rule "like for like"): the page names
// the substitute with its store and price once, the number it counts is the number it shows, and a reference price of another chain never shows a second estimate.
// Self-written notes.
import { beforeEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { useGuide } from "./setupHarness";

const g = useGuide();

const STORES = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Globus | Globus | | | | yes |

## Penny

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Penny | Butter | | 3 | 250 g | | | 2026-12-01 | manual |
`;
const LIST = "# List\n\n- [ ] 250 g Butter\n- [ ] 500 g Magerquark\n";
const reg = (product: string, p: number): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price: p,
  amount: "500 g",
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: "sq1",
  page: "",
});
const note = (chain: string, name: string, price: number) =>
  formatCatalog(
    {
      header: {
        chain,
        fetched: "2026-12-01T10:00",
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: [],
      },
      offers: [],
      regular: [reg("Speisequark Magerstufe", price)],
    },
    name,
    "en",
  );
const mount = (catalogs: Record<string, string>) => {
  const settings = { ...DEFAULTS, shopMaxStores: 2, shopStoreCost: 0, shopKmCost: 0 };
  const Page = () =>
    h(ShopPlanPage, {
      shopping: LIST,
      stores: STORES,
      catalogs,
      settings,
      ui: useShopPlanUi(),
      onStores: () => undefined,
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
};
const q = (s: string) => g.root.querySelector<HTMLElement>(s);
const buttons = () => [...g.root.querySelectorAll<HTMLButtonElement>(".rz-sp-variante")];

beforeEach(() => setLanguage("en"));

describe("a substitute in a store the selected variant does not use", () => {
  it("names the substitute with its store and price in 'Not in this plan', counts it as an estimate, and does not list the item as unpriced", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    // the store with the substitute covers the item (ADR 0012 addendum 03.12.2026, point 3): it is a variant, at the same number, and the 1-store plan is selected first
    expect(buttons().map((b) => b.textContent)).toEqual([
      "1 store: €4.50of which estimated €1.50",
      "2 stores: €4.50of which estimated €1.50, covers 1 more item",
    ]);
    const missing = q(".rz-sp-fehlt")?.textContent ?? "";
    expect(missing).toContain("Magerquark: substitute at Globus ≈ €1.50, estimated");
    expect(missing).not.toContain("no price yet");
    // the number of the button is the one in the big line, the 1,50 is the estimate named once, there is no hint about missing prices
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
    expect(q(".rz-sp-gesamt")?.textContent).not.toContain("without 1 item");
    expect(q("[data-reference]")).toBeNull();
  });
  it("shows the counted estimate, not a second one from the reference chain: the substitute of 1,50 in Globus, a reference price of 2,00", async () => {
    mount({ globus: note("globus", "Globus", 1.5), "aldi-nord": note("aldi-nord", "Aldi Nord", 2) });
    expect(q(".rz-sp-fehlt")?.textContent).toContain("substitute at Globus ≈ €1.50, estimated");
    expect(q("[data-reference]")).toBeNull();
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
    expect(g.root.textContent).not.toContain("2.00");
  });
});

describe("a substitute is no known price (ADR 0016, A2)", () => {
  it("does not count a store that has only a substitute for an item in 'Prices known for n of m items'", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    await act(() => {
      buttons()[1].click();
    });
    // Globus is in the plan and buys the Magerquark by substitute: that is covered, but the price is a guess, so no price is known for it
    expect(g.root.textContent).toContain("Buy at GlobusPrices known for 0 of 2 items");
    expect(g.root.textContent?.match(/Prices known for/g)).toHaveLength(2);
  });
});

describe("the parts of the total add up, with an estimate bought or only counted", () => {
  const parts = () => q(".rz-sp-gesamt .rz-leise")?.textContent ?? "";
  it("1 store: the substitute is counted, not bought, so it is its own term; 2 stores: it is bought and inside the bought items; the estimate is named in both", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
    // 3,00 bought + 1,50 not bought = 4,50; "of which estimated 1,50" is a part of the total, not a third term
    expect(parts()).toBe("bought items €3.00 · not bought €1.50");
    expect(q("[data-stand-in]")?.textContent).toBe("of which estimated €1.50");
    await act(() => {
      buttons()[1].click();
    });
    // 4,50 bought, nothing left over: the same estimate is inside the bought items and named under the total
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
    expect(parts()).toBe("bought items €4.50");
    expect(q("[data-stand-in]")?.textContent).toBe("of which estimated €1.50");
  });
});

describe("a substitute that the plan itself buys", () => {
  it("offers the store that only has the substitute as the 2-store variant ('covers 1 more'); at the same number the 1-store plan stays selected", () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    expect(buttons()).toHaveLength(2);
    expect(buttons().map((b) => b.classList.contains("an"))).toEqual([true, false]);
    expect(g.root.textContent).toContain("covers 1 more");
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
  });
  it("names the estimate under the total in the mode Only these stores, where no button names it", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    const only = [...g.root.querySelectorAll<HTMLElement>("button")].find((b) =>
      /Only these stores/.test(b.textContent ?? ""),
    );
    await act(() => {
      only?.click();
    });
    const boxes = [...g.root.querySelectorAll<HTMLInputElement>(".rz-sp-wahl input")];
    for (const b of boxes) if (!b.checked) await act(() => b.click());
    expect(q("[data-stand-in]")?.textContent).toContain("of which estimated €1.50");
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
  });
});
