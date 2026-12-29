// @vitest-environment jsdom
// An item that only a substitute product of a store outside the plan prices, on the page "Shopping plan" (ADR 0016, rule "like for like"): the page names
// the substitute with its store and price once, the number it counts is the number it shows, and a reference price of another chain never shows a second estimate.
// Self-written notes.
import { beforeEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { SubPage } from "../src/ui/subPages";
import { useShoppingUi } from "../src/ui/shoppingUi";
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
| Penny | Salz | | 5 | | | | 2026-12-01 | manual |
| Globus | Salz | | 0.1 | | | | 2026-12-01 | manual |
`;
const LIST = "# List\n\n- [ ] 250 g Butter\n- [ ] 500 g Magerquark\n";
// With salt on the list Globus is worth the visit (0,10 against 5,00), so the plan buys the Magerquark there by the substitute.
const WITH_SALT = `${LIST}- [ ] Salz\n`;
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
const mount = (catalogs: Record<string, string>, shopping = LIST) => {
  const settings = { ...DEFAULTS, shopMaxStores: 2, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0 };
  const Page = () =>
    h(ShopPlanPage, {
      shopping,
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
  it("names the substitute with its store and price, counts it as an estimate, and does not list the item as unpriced", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    // Penny is a full-range chain: it sells the Magerquark at a price not known, counted at the substitute's estimate; Globus would add nothing at the same number,
    // so there is no second variant (P4 of 07.12.2026)
    expect(buttons()).toHaveLength(0);
    expect(q(".rz-sp-fehlt summary")?.textContent).toBe("No known price in this plan (1)");
    const missing = q(".rz-sp-fehlt")?.textContent ?? "";
    expect(missing).toContain("Magerquark: substitute at Globus ≈ €1.50, estimated");
    expect(missing).not.toContain("no price yet");
    // the number of the button is the one in the big line, the 1,50 is the estimate named once, there is no hint about missing prices
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €4.50");
    expect(q(".rz-sp-gesamt")?.textContent).not.toContain("without a price");
    expect(q("[data-reference]")).toBeNull();
  });
  it("shows the counted estimate, not a second one from the reference chain: the substitute of 1,50 in Globus, a reference price of 2,00", async () => {
    mount({ globus: note("globus", "Globus", 1.5), "aldi-nord": note("aldi-nord", "Aldi Nord", 2) });
    expect(q(".rz-sp-fehlt")?.textContent).toContain("substitute at Globus ≈ €1.50, estimated");
    expect(q("[data-reference]")).toBeNull();
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €4.50");
    expect(g.root.textContent).not.toContain("2.00");
  });
});

describe("a substitute is no real price (ADR 0016, A2)", () => {
  it("counts only the real prices in the breakdown, and no second count stands under the store", async () => {
    mount({ globus: note("globus", "Globus", 1.5) }, WITH_SALT);
    // Globus is the plan and buys the Magerquark by substitute: that is covered, but the price is a guess, so only the salt has a real price of the plan
    expect(g.root.textContent).toContain(
      "Buy at Globusapprox. €4.60as of 1 DecIncludes an estimated €3.00 for 1 item.",
    );
    expect(g.root.textContent).not.toContain("Prices known for");
    expect(g.root.querySelector(".rz-sp-gesamt")?.textContent).toContain("Real prices for 1 of your 3 items.");
  });
});

describe("the parts of the total add up, with an estimate bought or only counted (#647)", () => {
  const lines = () => [...g.root.querySelectorAll(".rz-sp-aufschluss li")].map((li) => li.textContent);
  it("each 'of which estimated' sits under the line it is a part of: the estimate bought is under the bought items, the one only counted under the unknown price", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €4.50");
    // 3,00 bought + 1,50 at a price not known = 4,50; the 1,50 estimate is part of the unknown price
    expect(lines()).toEqual(["Items in the plan €3.00", "Price unknown €1.50", "Plan total €4.50"]);
    void act(() => render(null, g.root));
    mount({ globus: note("globus", "Globus", 1.5) }, WITH_SALT);
    // Globus buys salt 0,10 and the substitute 1,50; the butter it has no price for counts at Penny's 3,00. Before, "of which estimated" said 4,50 under "price unknown 3,00":
    // the substitute (1,50) is inside the bought items 1,60, the butter (3,00) is the whole unknown price
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €4.60");
    expect(lines()).toEqual([
      "Items in the plan €1.60",
      "of which estimated €1.50",
      "Price unknown €3.00",
      "Plan total €4.60",
    ]);
  });
});

describe("a substitute that the plan itself buys", () => {
  it("adds no variant for the store that only has the substitute: in a full-range chain the item counts the same in every plan (P4 of 07.12.2026)", () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    expect(buttons()).toHaveLength(0);
    expect(g.root.textContent).not.toContain("covers 1 more");
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €4.50");
  });
  it('says "approx." in the mode Only these stores, where the estimate is inside the items and no breakdown is needed', async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    const only = [...g.root.querySelectorAll<HTMLElement>("button")].find((b) =>
      /Only these stores/.test(b.textContent ?? ""),
    );
    await act(() => {
      only?.click();
    });
    const boxes = [...g.root.querySelectorAll<HTMLInputElement>(".rz-sp-wahl input")];
    for (const b of boxes) if (!b.checked) await act(() => b.click());
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €4.50");
  });
});

describe("the plan page and the shopping list say the same number and count (#647)", () => {
  // One definition (`lineTotals`): the plan total (ADR 0016 rule 3), and how many items are in it (with a price or an estimate, #732).
  const both = (catalogs: Record<string, string>, shopping: string) => {
    const Both = (p: { page: "shopPlan" | "shopping" }) => {
      const ui = useShoppingUi();
      return h(SubPage, {
        page: p.page,
        shopping,
        stores: STORES,
        catalogs,
        shoppingUi: ui,
        shopPlanUi: useShopPlanUi(),
        priceComparison: true,
        settings: {
          settings: () => ({ ...DEFAULTS, shopMaxStores: 2, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0 }),
        },
        onPage: () => undefined,
        onBack: () => undefined,
        onShoppingEdit: () => Promise.resolve(true),
      } as never);
    };
    void act(() => render(h(Both, { page: "shopPlan" }), g.root));
    const top = `${q(".rz-sp-gesamt-summe")?.textContent} · ${q(".rz-sp-anzahl")?.textContent}`;
    void act(() => render(null, g.root));
    void act(() => render(h(Both, { page: "shopping" }), g.root));
    const line = q(".rz-ek-planzeile")?.textContent ?? "";
    return { top, line };
  };
  it("the same, with a substitute and a usual price: both are estimates inside the number (#732)", () => {
    const { top, line } = both({ globus: note("globus", "Globus", 1.5) }, WITH_SALT);
    expect(top).toBe("approx. €4.60 · 3 of 3 items with a price");
    expect(line).toBe("Plan: Globus · approx. €4.60 · 3 of 3 with a price");
  });
  it("the same without any estimate", () => {
    const { top, line } = both({}, LIST);
    expect(top).toBe("€3.00 · 1 of 2 items with a price");
    expect(line).toBe("Plan: Penny · €3.00 · 1 of 2 with a price");
  });
});
