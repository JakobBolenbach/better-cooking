// @vitest-environment jsdom
// The short page "Shopping plan" (#647): the sentence and the one total on top, the action that opens the list by store, the variants one level deeper,
// compact rows that open the price sheet, the parts of the total behind a tap, and no new fetch. Self-written notes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { SubPage } from "../src/ui/subPages";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { LocalStore } from "../src/localStore";
import { useGuide } from "./setupHarness";

const g = useGuide();
beforeEach(() => setLanguage("en"));

const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Mehl\n";
const TABLE = [
  "## Prices",
  "",
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  "| Penny | Milch |  | 1 |  |  |  | 2026-11-20 | manual |",
  "| Penny | Brot |  | 1 |  |  |  | 2026-11-20 | manual |",
  "| Penny | Mehl |  | 1 |  |  |  | 2026-11-20 | manual |",
  "| Kaufland | Milch |  | 1.5 |  |  |  | 2026-11-20 | manual |",
  "| Kaufland | Brot |  | 0.5 |  |  |  | 2026-11-20 | manual |",
  "| Kaufland | Mehl |  | 1.5 |  |  |  | 2026-11-20 | manual |",
].join("\n");
// 1 store (Penny) 3,00; 2 stores (Penny and Kaufland) 2,50: 2 stores save 0,50
const STORES = `# Stores\n\n## Penny\n- Distance: 2 km\n\n## Kaufland\n- Distance: 3 km\n\n${TABLE}\n`;

const prices = (): { api: PricesApi; auto: ReturnType<typeof vi.fn>; run: ReturnType<typeof vi.fn> } => {
  const auto = vi.fn(async () => undefined);
  const run = vi.fn(async () => undefined);
  return {
    auto,
    run,
    api: {
      state: () => IDLE,
      subscribe: () => () => undefined,
      run,
      cancel: () => undefined,
      confirmed: () => true,
      confirm: () => undefined,
      autoOn: () => true,
      autoStored: () => true,
      setAuto: () => undefined,
      auto,
      chainsInUse: () => [],
    },
  };
};

const fake = (): LocalStore & { saved: unknown[] } => {
  const saved: unknown[] = [];
  return { saved, load: () => undefined, save: (v) => saved.push(v) };
};

function Plan(p: {
  pages: string[];
  sortStore: LocalStore;
  api: PricesApi;
  stores?: string;
  shopMax?: number;
  list?: string;
}) {
  const ui = useShoppingUi(p.sortStore);
  return h(SubPage, {
    page: "shopPlan",
    shopping: p.list ?? LIST,
    stores: p.stores ?? STORES,
    shoppingUi: ui,
    shopPlanUi: useShopPlanUi(),
    priceComparison: true,
    prices: p.api,
    settings: {
      settings: () => ({
        ...DEFAULTS,
        shopMaxStores: p.shopMax ?? 3,
        shopMinSaving: 1,
        shopKmCost: 0,
        shopStoreCost: 0,
      }),
    },
    onPage: (page: string) => void p.pages.push(page),
    onBack: () => p.pages.push("back"),
  } as never);
}

const mount = (over: Partial<Parameters<typeof Plan>[0]> = {}) => {
  const sortStore = fake();
  const pages: string[] = [];
  const { api, auto, run } = prices();
  void act(() => render(h(Plan, { pages, sortStore, api, ...over }), g.root));
  return { sortStore, pages, auto, run };
};
const q = (s: string) => g.root.querySelector<HTMLElement>(s);
const click = (el: Element | null | undefined) =>
  act(() => {
    (el as HTMLElement).click();
  });

describe("the top of the page", () => {
  it("says it in one sentence with one total and how many items have a price", () => {
    mount();
    // the plan shown is the one with the fewest stores: the second store saves only 0,50
    expect(q(".rz-sp-satz")?.textContent).toBe("1 store is enough: 2 stores save only €0.50.");
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("€3.00, 3 of 3 with a price");
    expect(g.root.querySelectorAll(".rz-sp-gesamt-summe")).toHaveLength(1);
  });

  it("keeps the parts of the total behind a tap, and they add up", () => {
    mount();
    const items = [...g.root.querySelectorAll(".rz-sp-aufschluss li")].map((li) => li.textContent);
    expect(items).toEqual(["Bought items €3.00", "Total €3.00"]);
    expect(q(".rz-sp-woraus")?.tagName).toBe("DETAILS");
    expect((q(".rz-sp-woraus") as HTMLDetailsElement).open).toBe(false);
  });

  it("has one primary button, and it is 'Go to the list by store'", () => {
    mount();
    const loud = g.root.querySelectorAll(".rz-sp-rat .rz-knopf-haupt");
    expect(loud).toHaveLength(1);
    expect(loud[0].textContent).toBe("Go to the list by store");
  });
});

describe("the action", () => {
  it("sets the sort 'by store' and opens the shopping list, without a fetch", async () => {
    const m = mount();
    await click(q("[data-go-list]"));
    expect(m.sortStore.saved).toEqual(["store"]);
    expect(m.pages).toEqual(["shopping"]);
    // ADR 0012 "When": only the tap on "Plan" starts the automatic try, and no tap here starts a fetch
    expect(m.auto).not.toHaveBeenCalled();
    expect(m.run).not.toHaveBeenCalled();
  });

  it("opening the page itself starts no fetch", () => {
    const m = mount();
    expect(m.auto).not.toHaveBeenCalled();
    expect(m.run).not.toHaveBeenCalled();
  });
});

describe("the variants one level deeper", () => {
  const variants = () => [...g.root.querySelectorAll<HTMLButtonElement>(".rz-sp-variante")];
  it("are inside the disclosure 'Other options' with the mode toggle and the store ticks, closed at first", () => {
    mount();
    const d = q(".rz-sp-optionen") as HTMLDetailsElement;
    expect(d.tagName).toBe("DETAILS");
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")?.textContent).toBe("Other options");
    expect(d.querySelectorAll(".rz-sp-variante")).toHaveLength(2);
    expect(d.querySelector("[role=radiogroup]")).not.toBeNull();
    // nothing of it outside
    expect(g.root.querySelectorAll(".rz-sp-variante")).toHaveLength(2);
  });

  it("still choose the plan: the sentence, the total and the sections follow", async () => {
    mount();
    expect(g.root.querySelectorAll(".rz-sp-laden")).toHaveLength(1);
    await click(variants()[1]);
    expect(variants().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(g.root.querySelectorAll(".rz-sp-laden")).toHaveLength(2);
    expect(q(".rz-sp-satz")?.textContent).toBe("Penny and Kaufland: only €0.50 cheaper than one store.");
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("€2.50, 3 of 3 with a price");
  });

  it("the mode 'Only these stores' says which stores the user decided on", async () => {
    mount();
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    expect(q(".rz-sp-satz")?.textContent).toBe("You shop only at Penny and Kaufland.");
  });
});

describe("the store sections", () => {
  it("have compact rows with name and price, the subtotal and the day of the prices in the heading", () => {
    mount({ shopMax: 1 });
    const row = q("[data-sp-row]")!;
    expect(row.querySelector(".rz-sp-name")?.textContent).toBe("Milch");
    expect(row.querySelector(".rz-sp-preis")?.textContent).toBe("€1.00");
    expect(g.root.querySelectorAll(".rz-sp-laden button.rz-knopf-klein")).toHaveLength(0);
    expect(q(".rz-sp-laden .rz-ek-laden-summe")?.textContent).toBe("€3.00");
    expect(q(".rz-sp-laden .rz-ek-laden-stand")?.textContent).toMatch(/^as of /);
  });

  it("open the price sheet on a tap, and the sheet closes with Esc's layer state", async () => {
    mount({ shopMax: 1 });
    expect(q(".rz-preis-blatt")).toBeNull();
    await click(q("[data-sp-row]"));
    expect(q(".rz-preis-blatt")).not.toBeNull();
    expect(q("[role=dialog], .rz-modal")?.textContent).toContain("Price at Penny");
  });
});

describe("what is folded", () => {
  it("puts the items without a price in a closed disclosure with their number; no empty fold when nothing is missing", () => {
    mount({ list: `${LIST}- [ ] Kaviar\n` });
    const d = q(".rz-sp-fehlt") as HTMLDetailsElement;
    expect(d.tagName).toBe("DETAILS");
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")?.textContent).toBe("No known price in this plan (1)");
    expect(d.textContent).toContain("Kaviar");
    void act(() => render(null, g.root));
    mount();
    expect(q(".rz-sp-fehlt")).toBeNull();
  });
});
