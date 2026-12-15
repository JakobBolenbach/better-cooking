// @vitest-environment jsdom
// The shopping list by store (#646): the sort "By store" only with a plan to show, sections with subtotals and prices, the plan line that replaces the
// "Plan" button, the price sheet with the plan page's choices, and a list that never fetches. Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShoppingPage } from "../src/ui/shoppingPage";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import type { ListPlanKit } from "../src/ui/useListPlan";
import { DEFAULTS } from "../src/settings";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { LocalStore } from "../src/localStore";
import { useGuide } from "./setupHarness";

const g = useGuide();

const LIST = "# Shopping list\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n- [x] 1 Brot\n";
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
const FETCHED_STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n\n## Lidl\n- Place: Köln\n";
const CATALOG = [
  "---",
  "better-cooking: fetched-prices",
  "chain: aldi-nord",
  "offers: 0",
  "regular: 1",
  "---",
  "# Aldi: fetched prices",
  "",
  "## Offers",
  "",
  "| Product | Price | From | Until | Id |",
  "| --- | --- | --- | --- | --- |",
  "",
  "## Regular prices",
  "",
  "| Product | Price | Amount | Seen | Kind | Id |",
  "| --- | --- | --- | --- | --- | --- |",
  "| Vollmilch 3,5% | 0.95 | 1 l | 2026-12-01 | regular | m1 |",
].join("\n");

/** Every way a fetch could start, as spies: none may be called by the list. */
const prices = () => {
  const spies = {
    run: vi.fn(async () => undefined),
    auto: vi.fn(async () => undefined),
    confirm: vi.fn(),
    setAuto: vi.fn(),
    cancel: vi.fn(),
  };
  const api: PricesApi = {
    state: () => IDLE,
    subscribe: () => () => undefined,
    confirmed: () => true,
    autoOn: () => true,
    autoStored: () => true,
    chainsInUse: () => [],
    ...spies,
  };
  return { api, spies };
};

const store = (initial: unknown = null) => {
  const s = { value: initial };
  return { s, api: { load: () => s.value, save: (v: unknown) => void (s.value = v) } as LocalStore };
};

function mount(
  o: {
    stores?: string;
    catalogs?: Record<string, string>;
    plan?: boolean;
    sortStore?: LocalStore;
    onPlan?: () => void;
    onEdit?: () => Promise<unknown>;
    api?: PricesApi;
    text?: string;
  } = {},
) {
  const onEdit = o.onEdit ?? vi.fn(async () => "written");
  const shoppingEdit = vi.fn(async () => true);
  const Page = () => {
    const ui = useShoppingUi(o.sortStore);
    const planUi = useShopPlanUi();
    const plan: ListPlanKit | undefined =
      o.plan === false
        ? undefined
        : {
            stores: o.stores ?? STORES,
            catalogs: o.catalogs,
            settings: { ...DEFAULTS, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0 },
            ui: planUi,
            prices: o.api,
            onEdit: onEdit,
          };
    return h(ShoppingPage, {
      text: o.text ?? LIST,
      ui,
      plan,
      onEdit: shoppingEdit as never,
      onOpenNote: () => undefined,
      onPlan: plan ? (o.onPlan ?? (() => undefined)) : undefined,
      onStores: plan ? () => undefined : undefined,
      onBack: () => undefined,
    });
  };
  void act(() => render(h(Page, {}), g.root));
  return { onEdit, shoppingEdit };
}
const text = () => g.root.textContent ?? "";
const chips = () => [...g.root.querySelectorAll(".rz-ek-sortschalter button")].map((b) => b.textContent);
const planButton = () => [...g.root.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Plan");
const planLine = () => g.root.querySelector<HTMLElement>(".rz-ek-planzeile");
const click = (el: Element | null | undefined) =>
  act(() => {
    (el as HTMLElement).click();
  });

describe("the sort option and the plan line", () => {
  it("offers 'By store' only with the price comparison on and a plan to show", () => {
    mount({ plan: false });
    expect(chips()).toEqual(["By category", "A–Z", "Z–A"]);
    expect(planLine()).toBeNull();
    render(null, g.root);
    mount({ stores: "" });
    expect(chips()).toEqual(["By category", "A–Z", "Z–A"]);
    expect(planButton()).toBeDefined();
    render(null, g.root);
    mount();
    expect(chips()).toEqual(["By category", "By store", "A–Z", "Z–A"]);
  });

  it("shows one plan line with stores, total and rows with a price, which replaces the Plan button and opens the plan page", async () => {
    const onPlan = vi.fn();
    mount({ onPlan });
    expect(planLine()!.textContent).toBe("Plan: Lidl + Aldi · approx. €2.18 · 2 of 3 with price");
    expect(planButton()).toBeUndefined();
    await click(planLine());
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it("keeps the Plan button where no plan can be shown", () => {
    mount({ text: "# Shopping list\n\n- [ ] Kaviar\n" });
    expect(planLine()).toBeNull();
    expect(planButton()).toBeDefined();
    expect(chips()).not.toContain("By store");
  });

  it("falls back to the categories when the remembered sort is 'by store' but there is no plan, and keeps the choice", () => {
    const s = store("store");
    mount({ plan: false, sortStore: s.api });
    expect(g.root.querySelectorAll(".rz-ek-regal").length).toBeGreaterThan(0);
    expect(s.s.value).toBe("store");
  });
});

describe("the list by store", () => {
  it("has a section per store with its subtotal, prices at the rows and a last section without price", async () => {
    mount();
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const sections = [...g.root.querySelectorAll(".rz-ek-gruppe:not(.rz-ek-erledigt)")];
    expect(sections.map((s) => s.querySelector("h2")?.textContent)).toEqual(["Lidl", "Aldi", "No price"]);
    expect(sections[0].querySelector(".rz-ek-laden-summe")?.textContent).toBe("€1.19");
    expect(sections[1].querySelector(".rz-ek-laden-summe")?.textContent).toBe("€0.99");
    expect(sections[1].querySelector(".rz-ek-preis")?.textContent).toBe("€0.99");
    expect(sections[2].querySelector(".rz-ek-preis")).toBeNull();
    expect([...sections[2].querySelectorAll(".rz-ek-name")].map((e) => e.textContent)).toEqual(["Kaviar"]);
    expect(text()).toContain("Done (1)");
  });

  it("remembers the choice like the other sorts", async () => {
    const s = store();
    mount({ sortStore: s.api });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    expect(s.s.value).toBe("store");
  });

  it("checks off a row as in the other sorts", async () => {
    const { shoppingEdit } = mount();
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    await click(g.root.querySelector("[role=checkbox]"));
    expect(shoppingEdit).toHaveBeenCalledWith(expect.objectContaining({ kind: "check", checked: true }));
  });
});

describe("the price sheet", () => {
  const open = async () => {
    const m = mount({ stores: FETCHED_STORES, catalogs: { "aldi-nord": CATALOG } });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    await click(g.root.querySelector(".rz-ek-preis"));
    return m;
  };
  const sheetButton = (label: string) =>
    [...g.root.querySelectorAll<HTMLElement>(".rz-fenster button")].find((b) => b.textContent === label);

  it("shows what the plan page shows for the line and the two choices", async () => {
    await open();
    const sheet = g.root.querySelector(".rz-fenster")!;
    expect(sheet.getAttribute("role")).toBe("dialog");
    expect(sheet.textContent).toContain("Price at Aldi");
    expect(sheet.textContent).toContain("Vollmilch 3,5%");
    expect(sheet.querySelector(".rz-sp-fakten")?.textContent).toContain("as of 1 Dec");
    expect(sheetButton("Not this product")).toBeDefined();
    expect(sheetButton("Always this one")).toBeDefined();
  });

  it("writes the choices through the same edit as the plan page and closes", async () => {
    const { onEdit } = await open();
    await click(sheetButton("Not this product"));
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "choice",
      edit: { kind: "set", item: "Milch", store: "Aldi Nord", product: "Vollmilch 3,5%", choice: "no" },
    });
    expect(g.root.querySelector(".rz-fenster")).toBeNull();
    expect(g.root.querySelector(".rz-plan-rueckgaengig")?.textContent).toContain("Vollmilch 3,5%");
    await click(g.root.querySelector(".rz-ek-preis"));
    await click(sheetButton("Always this one"));
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "choice",
      edit: { kind: "set", item: "Milch", store: "Aldi Nord", product: "Vollmilch 3,5%", choice: "yes" },
    });
  });

  it("closes with Done", async () => {
    await open();
    await click(sheetButton("Done"));
    expect(g.root.querySelector(".rz-fenster")).toBeNull();
  });
});

describe("the list never fetches", () => {
  it("starts nothing when it is shown, sorted by store, a price is opened or the plan line is only drawn", async () => {
    const { api, spies } = prices();
    mount({ api, stores: FETCHED_STORES, catalogs: { "aldi-nord": CATALOG } });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    await click(g.root.querySelector(".rz-ek-preis"));
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "Done"));
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By category"));
    for (const spy of Object.values(spies)) expect(spy).not.toHaveBeenCalled();
  });
});
