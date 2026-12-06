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

describe("a substitute in a store the variant does not use", () => {
  it("names the substitute with its store and price in 'Not in this plan', counts it as an estimate, and does not list the item as unpriced", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    // the store with the substitute covers one item more, but both buttons show the same number: the plan with fewer stores is selected first
    expect(buttons()).toHaveLength(2);
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    const missing = q(".rz-sp-fehlt")?.textContent ?? "";
    expect(missing).toContain("Magerquark: substitute at Globus ≈ €1.50, estimated");
    expect(missing).not.toContain("no price yet");
    // the number of the button is the one in the big line, the 1,50 is the estimate named once, there is no hint about missing prices
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
    expect(buttons()[0].textContent).toContain("of which estimated €1.50");
    expect(q(".rz-sp-gesamt")?.textContent).toContain("including 1 item this plan does not buy");
    expect(q(".rz-sp-gesamt")?.textContent).not.toContain("without 1 item");
    expect(q("[data-reference]")).toBeNull();
  });
  it("shows the counted estimate, not a second one from the reference chain: the substitute of 1,50 in Globus, a reference price of 2,00", () => {
    mount({ globus: note("globus", "Globus", 1.5), "aldi-nord": note("aldi-nord", "Aldi Nord", 2) });
    expect(q(".rz-sp-fehlt")?.textContent).toContain("substitute at Globus ≈ €1.50, estimated");
    expect(q("[data-reference]")).toBeNull();
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("Total €4.50");
    expect(g.root.textContent).not.toContain("2.00");
  });
});

describe("a substitute that the plan itself buys", () => {
  it("names the same estimate on both variant buttons, bought in the 2-store plan and counted in the 1-store plan; the tie selects the plan with fewer stores", async () => {
    mount({ globus: note("globus", "Globus", 1.5) });
    const texts = buttons().map((b) => b.textContent ?? "");
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain("of which estimated €1.50");
    expect(texts[1]).toContain("of which estimated €1.50");
    expect(texts[1]).toContain("covers 1 more");
    expect(buttons()[0].getAttribute("aria-pressed")).toBe("true");
    // the tap on the second button shows the plan that buys the substitute, with the same big number
    await act(() => {
      buttons()[1].click();
    });
    expect(buttons()[1].getAttribute("aria-pressed")).toBe("true");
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
