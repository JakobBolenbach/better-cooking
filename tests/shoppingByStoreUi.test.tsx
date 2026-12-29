// @vitest-environment jsdom
// The shopping list by store (#646): the sort "By store" only with a plan to show, sections with subtotals and prices, the plan line that replaces the
// "Plan" button, the price sheet with the plan page's choices, and a list that never fetches. Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { applyShoppingEdit, type ShoppingEdit } from "../src/shoppingEdit";
import { applyStoresEdit, type StoresEdit } from "../src/storesEdit";
import { mark } from "../src/ui/shoppingByStore";
import { mayMove } from "../src/ui/buyAt";
import type { LineView } from "../src/shopPlanView";
import { ShoppingPage } from "../src/ui/shoppingPage";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import type { ListPlanKit } from "../src/ui/useListPlan";
import { addDays } from "../src/mealPlan";
import { todayIso } from "../src/parse";
import { DEFAULTS } from "../src/settings";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { LocalStore } from "../src/localStore";
import { useGuide } from "./setupHarness";
import { checkedRows, radioRow, radioRows, rowLabel } from "./buyAtRows";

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

let storesNow = "";
function mount(
  o: {
    stores?: string;
    catalogs?: Record<string, string>;
    plan?: boolean;
    sortStore?: LocalStore;
    onPlan?: () => void;
    onEdit?: (e: StoresEdit) => Promise<unknown>;
    appPrices?: boolean;
    /** Edits change the text, like the plugin does. */
    live?: boolean;
    /** The notes' texts come as a new object on every render, as every read of the notes gives one. */
    freshCatalogs?: boolean;
    storeCost?: number;
    api?: PricesApi;
    text?: string;
    /** The page cannot write to the Stores note. */
    readOnly?: boolean;
    /** Edits of the Stores note change its text, like the plugin does. */
    liveStores?: boolean;
    /** The maximum of stores (`shopMaxStores`), and the kind of plan of the page. */
    maxStores?: number;
    mode?: "chosen";
  } = {},
) {
  const onEdit = o.onEdit ?? vi.fn(async (_e: StoresEdit) => "written");
  const shoppingEdit = vi.fn(async () => true);
  const Page = () => {
    const [note, setNote] = useState(o.text ?? LIST);
    const live = (e: ShoppingEdit) => {
      setNote((t) => applyShoppingEdit(t, e, "Shopping list", [], "en"));
      return Promise.resolve(true);
    };
    const [stores, setStores] = useState(o.stores ?? STORES);
    storesNow = stores;
    const edit = (e: StoresEdit) => {
      void onEdit(e);
      if (o.liveStores) setStores((t) => applyStoresEdit(t, e, "en"));
      return Promise.resolve("written");
    };
    const ui = useShoppingUi(o.sortStore);
    const planUi = useShopPlanUi();
    if (o.mode && planUi.mode !== o.mode) planUi.setMode(o.mode);
    const plan: ListPlanKit | undefined =
      o.plan === false
        ? undefined
        : {
            stores,
            catalogs: o.freshCatalogs ? { ...o.catalogs } : o.catalogs,
            settings: {
              ...DEFAULTS,
              shopMinSaving: 0,
              ...(o.maxStores ? { shopMaxStores: o.maxStores } : {}),
              shopStoreCost: o.storeCost ?? 0,
              shopKmCost: 0,
              shopAppPrices: !!o.appPrices,
            },
            ui: planUi,
            prices: o.api,
            onEdit: o.readOnly ? undefined : edit,
          };
    return h(ShoppingPage, {
      text: note,
      ui,
      plan,
      onEdit: (o.live ? live : shoppingEdit) as never,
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
    expect(planLine()!.textContent).toBe("Plan: Lidl + Aldi · €2.18 · 2 of 3 with a price");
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
  it("has a section per store with its subtotal and prices at the rows; an item without a price is a row of the main store without a price, no section of its own", async () => {
    mount();
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const sections = [...g.root.querySelectorAll(".rz-ek-gruppe:not(.rz-ek-erledigt)")];
    expect(sections.map((s) => s.querySelector("h2")?.textContent)).toEqual(["Lidl", "Aldi"]);
    expect(sections[0].querySelector(".rz-ek-laden-summe")?.textContent).toBe("approx. €1.19 for 1 of 2");
    expect(sections[1].querySelector(".rz-ek-laden-summe")?.textContent).toBe("€0.99");
    expect(sections[1].querySelector(".rz-ek-preis")?.textContent).toBe("€0.99");
    expect(text()).not.toContain("No price");
    // a tie of one item each: the first stop of the route
    expect([...sections[0].querySelectorAll(".rz-ek-name")].map((e) => e.textContent)).toContain("Kaviar");
    const caviar = [...sections[0].querySelectorAll("li")].find((li) => li.textContent?.includes("Kaviar"))!;
    // no price: only the small store sign that opens the sheet
    expect(caviar.querySelector(".rz-ek-preis")?.textContent).toBe("");
    expect(caviar.querySelector(".rz-ek-preis")?.getAttribute("aria-label")).toBe("Choose the store for Kaviar");
    // the subtotal counts priced items only and says so (#718)
    expect(sections[0].querySelector(".rz-ek-laden-summe")?.textContent).toBe("approx. €1.19 for 1 of 2");
    expect(text()).toContain("Done (1)");
  });

  it("shows a plan of reference prices alone: its rows with their prices under 'No store', and the sum (#732)", async () => {
    mount({
      stores: "# Stores\n\n## Lidl\n- Distance: 2 km\n",
      catalogs: { "aldi-nord": CATALOG },
      text: "# Shopping list\n\n- [ ] 1 l Milch\n- [ ] Kaviar\n",
    });
    expect(planLine()!.textContent).toBe("Plan: no store · approx. €0.95 · 1 of 2 with a price");
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const section = g.root.querySelector(".rz-ek-gruppe:not(.rz-ek-erledigt)")!;
    expect(section.querySelector("h2")?.textContent).toBe("No store");
    expect(section.querySelector(".rz-ek-laden-summe")?.textContent).toBe("approx. €0.95 for 1 of 2");
    expect(section.querySelector(".rz-ek-preis")?.textContent).toBe("≈ €0.95reference price (Aldi Nord)");
    await click(section.querySelector(".rz-ek-preis"));
    expect(text()).toContain("Counted with: reference price (Aldi Nord), ≈ €0.95.");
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

  it("shows what the plan page shows for the line, without product choices", async () => {
    await open();
    const sheet = g.root.querySelector(".rz-fenster")!;
    expect(sheet.getAttribute("role")).toBe("dialog");
    expect(sheet.textContent).toContain("Price at Aldi");
    expect(sheet.textContent).toContain("Vollmilch 3,5%");
    expect(sheet.querySelectorAll(".rz-fenster-kopf button")).toHaveLength(1);
    expect(sheet.textContent).not.toContain("Done");
    expect(sheet.querySelector(".rz-sp-fakten")?.textContent).toContain("as of 1 Dec");
    expect(sheetButton("Not this product")).toBeUndefined();
    expect(sheetButton("Always this one")).toBeUndefined();
  });

  it("closes with its one close button", async () => {
    await open();
    await click(g.root.querySelector(".rz-fenster-kopf button"));
    expect(g.root.querySelector(".rz-fenster")).toBeNull();
  });
});

describe("the maximum of stores in the sheet (#675)", () => {
  // Mehl is chosen at Lidl and the maximum is 1: choosing Aldi for the milk would be the second chosen store.
  const PINNED = applyStoresEdit(STORES, { kind: "pin", edit: { kind: "set", item: "Mehl", store: "Lidl" } }, "en");
  const rows = async (mode?: "chosen") => {
    mount({ stores: PINNED, maxStores: 1, ...(mode ? { mode } : {}) });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const milk = [...g.root.querySelectorAll<HTMLElement>(".rz-ek-preis")].find((b) =>
      b.closest("li")?.textContent?.includes("Milch"),
    );
    await click(milk);
    return radioRows(g.root).map((r) => r.textContent ?? "");
  };

  it("says quietly beside the store whose choice would go over the maximum", async () => {
    const list = await rows();
    expect(list.find((r) => r.includes("Aldi"))).toContain("your 2nd chosen store, maximum 1");
    expect(list.find((r) => r.includes("Lidl")) ?? "").not.toContain("maximum");
  });

  it("is silent in 'Only these stores', also on the list by store", async () => {
    const list = await rows("chosen");
    expect(list.length).toBeGreaterThan(0);
    expect(list.join(" ")).not.toContain("chosen store");
  });
});

describe("one key, a can and loose goods", () => {
  const LIST2 = "# Shopping list\n\n- [ ] 2 Dosen Tomaten (400 g)\n- [ ] 500 g Tomaten\n";
  // The can has a hand price (no product, no choice), the loose goods a fetched product: two items of one key in one store.
  const STORES2 = `${FETCHED_STORES}\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Tomaten |  | 3.99 | 400 g |  |  | 2026-12-10 | manual |\n`;
  const TOMATOES = CATALOG.replace(
    "| Vollmilch 3,5% | 0.95 | 1 l | 2026-12-01 | regular | m1 |",
    "| Tomaten | 2.49 | 1 kg | 2026-12-01 | regular | t2 |",
  );
  it("opens the sheet of the row that was tapped, with the product of its own line", async () => {
    mount({ stores: STORES2, catalogs: { "aldi-nord": TOMATOES }, text: LIST2 });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const prices = [...g.root.querySelectorAll<HTMLElement>(".rz-ek-preis")];
    if (prices.length !== 2) throw new Error(text());
    const names = prices.map((b) => b.closest("li")!.querySelector(".rz-ek-name")?.textContent);
    const loose = prices[names.indexOf("Tomaten")];
    const can = prices[names.indexOf("Tomaten (400 g)")];
    await click(can);
    expect(g.root.querySelector(".rz-fenster .rz-sp-produkt")).toBeNull();
    await click(g.root.querySelector(".rz-fenster-kopf button"));
    await click(loose);
    expect(g.root.querySelector(".rz-fenster .rz-sp-produkt")?.textContent).toBe("Tomaten");
  });
});

describe("dates and marks", () => {
  const OLD = STORES.replace("| Lidl | Milch |  | 1.40 | 1 l |  |  |  | manual |\n", "")
    .replace(
      "| Aldi | Milch |  | 0.99 | 1 l |  |  |  | manual |",
      "| Aldi | Milch |  | 0.99 | 1 l |  |  | 2026-01-05 | flyer (app) |",
    )
    .replace(
      "| Lidl | Mehl |  | 1.19 | 1 kg |  |  |  | manual |",
      `| Lidl | Mehl |  | 1.19 | 1 kg | ${addDays(todayIso(), -2)} | ${addDays(todayIso(), 3)} | ${addDays(todayIso(), -2)} | flyer |\n| Lidl | Mehl |  | 1.49 | 1 kg |  |  |  | manual |`,
    );
  const small = () => g.root.querySelector(".rz-ek-preis small")?.textContent;
  const byStore = () => click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
  it("names the date of the prices in the store heading and marks an offer quietly", async () => {
    mount({ stores: OLD });
    await byStore();
    expect(g.root.querySelector(".rz-ek-laden-stand")?.textContent).toMatch(/^as of /);
    expect(small()).toBe("offer");
  });
  it("shows no earlier, old or app-only words under a price in the rows; they are in the sheet a tap on the price opens", async () => {
    mount({
      stores: STORES.replace(/\| Lidl \|.*\n/g, "").replace(
        "|  |  |  | manual |",
        "|  |  | 2026-01-05 | flyer (app) |",
      ),
      appPrices: true,
    });
    await byStore();
    expect(small()).toBeUndefined();
    // an old price has no warning colour in a row; only the sheet names it
    expect(g.root.querySelector(".rz-ek-preis.alt")).toBeNull();
    expect(g.root.querySelector(".rz-ek-preis")?.textContent).toBe("€0.99");
    await click(g.root.querySelector(".rz-ek-preis"));
    const sheet = g.root.querySelector(".rz-preis-blatt")?.textContent ?? "";
    expect(sheet).toContain("app only");
    // the sheet names the old price by its own words, with the day it was seen
    expect(sheet).toContain("old price, seen 5 Jan");
    expect(g.root.querySelector(".rz-ek-laden-stand")?.textContent).toMatch(/^as of 5 Jan/);
  });
});

describe("the plan stays while rows are checked off", () => {
  it("keeps the stores and prices of the rows left, drops the store that has none from the sections; the plan line keeps the plan's stores, total and count", async () => {
    mount({ live: true });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    expect(planLine()!.textContent).toBe("Plan: Lidl + Aldi · €2.18 · 2 of 3 with a price");
    const milk = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Milch"))!;
    await click(milk.querySelector("[role=checkbox]"));
    expect([...g.root.querySelectorAll(".rz-ek-laden-titel")].map((e) => e.textContent)).toEqual(["Lidl"]);
    // the line describes the plan the list keeps (the snapshot), not the open rows: it does not shrink while rows are ticked off
    expect(planLine()!.textContent).toBe("Plan: Lidl + Aldi · €2.18 · 2 of 3 with a price");
    expect(g.root.querySelector(".rz-ek-laden-summe")?.textContent).toBe("approx. €1.19 for 1 of 2");
  });
  it("works out a new plan when a row is added", async () => {
    mount({ live: true });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const input = g.root.querySelector<HTMLInputElement>(".rz-ek-neu input")!;
    await act(() => {
      input.value = "1 Brot";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(g.root.querySelector(".rz-ek-neu button[type=submit]"));
    expect(planLine()!.textContent).toBe("Plan: Lidl + Aldi · €2.18 · 2 of 4 with a price");
  });
});

describe("the plan stays while rows are checked off, in the plugin's conditions", () => {
  const TEXT = "# Shopping list\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] 1 Brot\n";
  const price = (store: string, item: string, p: string) =>
    `| ${store} | ${item} |  | ${p} | ${item === "Mehl" ? "1 kg" : item === "Milch" ? "1 l" : "1"} |  |  |  | manual |`;
  // Milk is cheap at Aldi, flour and bread at Lidl: with a cost per store the plan uses both. Without the flour, a new plan would buy milk and bread at Aldi alone.
  const NOTE = `${STORES.split("## Prices")[0]}## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${[
    price("Aldi", "Milch", "0.50"),
    price("Lidl", "Milch", "2.00"),
    price("Lidl", "Mehl", "1.00"),
    price("Aldi", "Mehl", "3.00"),
    price("Aldi", "Brot", "1.10"),
    price("Lidl", "Brot", "1.00"),
  ].join("\n")}\n`;
  it("keeps sections and prices after a tick although the notes arrive as a new, equal object and a new plan would differ", async () => {
    mount({ live: true, freshCatalogs: true, stores: NOTE, text: TEXT, storeCost: 1 });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    const sections = () =>
      [...g.root.querySelectorAll(".rz-ek-gruppe:not(.rz-ek-erledigt)")].map(
        (s) =>
          `${s.querySelector("h2")?.textContent}:${[...s.querySelectorAll(".rz-ek-name")].map((n) => n.textContent).join(",")}`,
      );
    const before = sections();
    expect(before.some((s) => s.startsWith("Lidl:") && s.includes("Brot"))).toBe(true);
    const flour = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Mehl"))!;
    await click(flour.querySelector("[role=checkbox]"));
    const after = sections();
    expect(after.some((s) => s.startsWith("Lidl:") && s.includes("Brot"))).toBe(true);
    expect(after.some((s) => s.startsWith("Aldi:") && s.includes("Milch"))).toBe(true);
    expect(planLine()!.textContent).toMatch(/Lidl/);
  });
  it("closes the price sheet when the plan it was opened from is replaced", async () => {
    mount({ live: true, stores: NOTE, text: TEXT, storeCost: 1 });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    await click(g.root.querySelector(".rz-ek-preis"));
    expect(g.root.querySelector(".rz-fenster")).not.toBeNull();
    const input = g.root.querySelector<HTMLInputElement>(".rz-ek-neu input")!;
    await act(() => {
      input.value = "1 Salz";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(g.root.querySelector(".rz-ek-neu button[type=submit]"));
    expect(g.root.querySelector(".rz-fenster")).toBeNull();
  });
  it("says approx. in the plan line when a price in it is an estimate", async () => {
    mount({ stores: STORES, text: "# Shopping list\n\n- [ ] 1 l Milch\n- [ ] 1 Zwiebel\n" });
    expect(planLine()!.textContent).not.toMatch(/approx\./);
    render(null, g.root);
    mount({
      stores: FETCHED_STORES,
      catalogs: { "aldi-nord": CATALOG.replace("| Vollmilch 3,5% | 0.95 | 1 l |", "| Zwiebeln | 1.49 | 1 kg |") },
      text: "# Shopping list\n\n- [ ] 2 Zwiebeln\n",
    });
    expect(planLine()!.textContent).toMatch(/^Plan: Aldi Nord · approx\. /);
  });
});

describe("the list never fetches", () => {
  it("starts nothing when it is shown, sorted by store, a price is opened or the plan line is only drawn", async () => {
    const { api, spies } = prices();
    mount({ api, stores: FETCHED_STORES, catalogs: { "aldi-nord": CATALOG } });
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
    await click(g.root.querySelector(".rz-ek-preis"));
    await click(g.root.querySelector(".rz-fenster-kopf button"));
    await click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By category"));
    for (const spy of Object.values(spies)) expect(spy).not.toHaveBeenCalled();
  });
});

describe("the word under a price in a row (#658)", () => {
  it("is 'offer' for an offer and nothing for every other detail of a price", () => {
    const line = { price: 1, offer: true, old: true, earlier: true, aiNo: true, appOnly: true } as LineView;
    expect(mark(line)).toBe("offer");
    expect(mark({ ...line, offer: false })).toBe("");
  });
});

describe("Buy at: the store of an item chosen by hand (#659)", () => {
  const byStore = () => click([...g.root.querySelectorAll("button")].find((b) => b.textContent === "By store"));
  const sheetButton = (label: string) => radioRow(g.root, label);
  const group = () => g.root.querySelector<HTMLElement>('.rz-fenster [role=group][aria-labelledby="rz-kaufen-titel"]');

  it("is in the sheet of a price: 'Automatic' first and chosen without a choice, then the stores of the plan, with the prices there", async () => {
    mount();
    await byStore();
    await click(g.root.querySelector(".rz-ek-preis"));
    expect(group()?.getAttribute("aria-labelledby")).toBe("rz-kaufen-titel");
    expect(g.root.querySelector("#rz-kaufen-titel")?.textContent).toBe("Buy at");
    const rows = radioRows(group()!);
    expect(rows.map(rowLabel)).toEqual(["Automatic", "Lidl", "Aldi"]);
    expect(rows.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    // the choice is carried out at once, so the rows are buttons (every one in the tab order), no radios; the choice is marked by a tick as well as by colour
    expect(rows.map((b) => b.tabIndex)).toEqual([0, 0, 0]);
    expect(g.root.querySelector(".rz-fenster [role=radio]")).toBeNull();
    expect(rows[0].querySelector("svg")).not.toBeNull();
    expect(rows[1].querySelector("svg")).toBeNull();
    // the plan buys the item in the store whose line opened the sheet: "Automatic" names it
    expect(rows[0].textContent).toMatch(/^Automatic · (Lidl|Aldi)/);
  });

  it("writes nothing until a row is chosen, and says that a store stays until Automatic is chosen", async () => {
    const { onEdit } = mount();
    await byStore();
    await click(g.root.querySelector(".rz-ek-preis"));
    expect(onEdit).not.toHaveBeenCalled();
    expect(g.root.querySelector(".rz-fenster")?.textContent).toContain(
      "A chosen store stays until you choose Automatic.",
    );
  });

  it("writes the pin of the item to the store through the page's edit and closes the sheet", async () => {
    const { onEdit } = mount();
    await byStore();
    // the row of Milch: Aldi sells it for 0.99, the plan buys it there
    const milk = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Milch"))!;
    await click(milk.querySelector(".rz-ek-preis"));
    await click(sheetButton("Lidl"));
    expect(onEdit).toHaveBeenLastCalledWith({ kind: "pin", edit: { kind: "set", item: "Milch", store: "Lidl" } });
    expect(g.root.querySelector(".rz-fenster")).toBeNull();
  });

  it("shows the price of the item per store where the plan has one", async () => {
    mount();
    await byStore();
    const milk = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Milch"))!;
    await click(milk.querySelector(".rz-ek-preis"));
    expect(radioRow(g.root, "Aldi")?.textContent).toContain("€0.99");
    // Lidl sells it too, at the price the plan itself could use there (it is no stop for this item)
    expect(radioRow(g.root, "Lidl")?.querySelector(".rz-kaufen-preis")?.textContent).toBe("€1.40");
  });

  it("is reachable for an item without a price: the row's store sign opens a sheet with only 'Buy at'", async () => {
    const { onEdit } = mount();
    await byStore();
    const caviar = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Kaviar"))!;
    await click(caviar.querySelector(".rz-ek-preis"));
    const sheet = g.root.querySelector(".rz-fenster")!;
    expect(sheet.textContent).toContain("Kaviar");
    // the store the list puts it in has no price for it: the sheet says so once, and does not add that no price is known
    expect(sheet.textContent).toMatch(/No price at (Lidl|Aldi)\./);
    expect(sheet.textContent).not.toContain("No price is known");
    expect(sheetButton("Not this product")).toBeUndefined();
    // no store has a price for it: every row says so quietly, and "Automatic" names the store the list puts it in
    expect(radioRows(group()!).map((r) => r.querySelector(".rz-kaufen-preis")?.textContent ?? "")).toEqual([
      "",
      "no price",
      "no price",
    ]);
    expect(radioRow(group()!, "Automatic")?.textContent).toMatch(/^Automatic · (Lidl|Aldi)$/);
    await click(sheetButton("Aldi"));
    expect(onEdit).toHaveBeenLastCalledWith({ kind: "pin", edit: { kind: "set", item: "Kaviar", store: "Aldi" } });
  });

  it("shows the choice made and takes it back with 'Automatic'", async () => {
    const note = `${STORES}\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Lidl |  | buy here |\n`;
    const { onEdit } = mount({ stores: note });
    await byStore();
    const sections = [...g.root.querySelectorAll(".rz-ek-gruppe")];
    const lidl = sections.find((x) => x.querySelector("h2")?.textContent === "Lidl")!;
    // the pinned item is bought at Lidl at Lidl's price, though Aldi is cheaper
    const milk = [...lidl.querySelectorAll("li")].find((li) => li.textContent?.includes("Milch"))!;
    expect(milk.querySelector(".rz-ek-preis")?.textContent).toBe("€1.40");
    await click(milk.querySelector(".rz-ek-preis"));
    expect(checkedRows(group()!)).toEqual(["Lidl"]);
    expect(radioRow(group()!, "Automatic")?.textContent).toBe("Automatic");
    await click(sheetButton("Automatic"));
    expect(onEdit).toHaveBeenLastCalledWith({ kind: "pin", edit: { kind: "remove", item: "Milch", store: "Lidl" } });
  });

  it("plans again with the choice: the row moves to the chosen store with that store's price, and back with 'Automatic'", async () => {
    mount({ liveStores: true });
    await byStore();
    const section = (name: string) =>
      [...g.root.querySelectorAll(".rz-ek-gruppe")].find((x) => x.querySelector("h2")?.textContent === name);
    const milkIn = (name: string) =>
      [...(section(name)?.querySelectorAll("li") ?? [])].find((li) => li.textContent?.includes("Milch"));
    expect(milkIn("Aldi")?.querySelector(".rz-ek-preis")?.textContent).toBe("€0.99");
    await click(milkIn("Aldi")?.querySelector(".rz-ek-preis"));
    await click(sheetButton("Lidl"));
    expect(milkIn("Aldi")).toBeUndefined();
    expect(milkIn("Lidl")?.querySelector(".rz-ek-preis")?.textContent).toBe("€1.40");
    await click(milkIn("Lidl")?.querySelector(".rz-ek-preis"));
    await click(sheetButton("Automatic"));
    expect(milkIn("Aldi")?.querySelector(".rz-ek-preis")?.textContent).toBe("€0.99");
  });

  it("writes the word of the note's language through the page: 'hier kaufen' into a German note", async () => {
    const de = `# Läden\n\n## Lidl\n- Distance: 2 km\n\n## Aldi\n- Distance: 3 km\n\n## Preise\n\n| Laden | Artikel | Marke | Preis | Menge | Von | Bis | Gesehen | Quelle |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Aldi | Milch |  | 0.99 | 1 l |  |  |  | manuell |\n| Lidl | Milch |  | 1.40 | 1 l |  |  |  | manuell |\n`;
    mount({ stores: de, liveStores: true, text: "# Einkaufsliste\n\n- [ ] 1 l Milch\n- [ ] Kaviar\n" });
    await byStore();
    const milk = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Milch"))!;
    await click(milk.querySelector(".rz-ek-preis"));
    await click(sheetButton("Lidl"));
    expect(storesNow).toContain("## Produktwahl");
    expect(storesNow).toContain("| Milch | Lidl |  | hier kaufen |");
    expect(storesNow).not.toContain("buy here");
  });

  it("does not show a choice for a store that is set to no: the sheet lists only used stores and 'Automatic' is the choice", async () => {
    const note = [
      "# Stores",
      "",
      "## Branches",
      "",
      "| Chain | Store | Address | Coordinates | Id | Use |",
      "| --- | --- | --- | --- | --- | --- |",
      "| Aldi Nord | Aldi | | | | no |",
      "",
      "## Lidl",
      "- Distance: 2 km",
      "",
      "## Prices",
      "",
      "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| Lidl | Milch |  | 1.40 | 1 l |  |  |  | manual |",
      "",
      "## Product choices",
      "",
      "| Item | Store | Product | Choice |",
      "| --- | --- | --- | --- |",
      "| Milch | Aldi |  | buy here |",
      "",
    ].join("\n");
    mount({ stores: note });
    await byStore();
    await click(g.root.querySelector(".rz-ek-preis"));
    expect(radioRows(group()!).map(rowLabel)).toEqual(["Automatic", "Lidl"]);
    expect(checkedRows(group()!)).toEqual(["Automatic"]);
  });

  it("puts the focus on the row of the item in its new store after the plan is drawn again", async () => {
    mount({ liveStores: true });
    await byStore();
    const milk = [...g.root.querySelectorAll("li")].find((li) => li.textContent?.includes("Milch"))!;
    await click(milk.querySelector(".rz-ek-preis"));
    await click(sheetButton("Lidl"));
    await act(() => new Promise<void>((r) => setTimeout(r, 0)));
    const active = activeDocument.activeElement as HTMLElement;
    expect(active.closest("li")?.textContent).toContain("Milch");
    expect(active.closest("section")?.querySelector("h2")?.textContent).toBe("Lidl");
  });

  it("finds the moved row by its item, not by its name: two rows of the same name", async () => {
    mount({
      liveStores: true,
      text: "# Shopping list\n\n- [ ] 1 l Milch\n- [ ] 2 l Milch, kalt · Suppe\n- [ ] Kaviar\n",
    });
    await byStore();
    const rows = [...g.root.querySelectorAll("li[data-item]")];
    expect(rows.length).toBeGreaterThan(1);
    expect(new Set(rows.map((r) => r.getAttribute("data-item"))).size).toBeGreaterThan(0);
    const milk = rows.find((li) => li.textContent?.includes("Milch"))!;
    const item = milk.getAttribute("data-item");
    await click(milk.querySelector(".rz-ek-preis"));
    await click(sheetButton("Lidl"));
    await act(() => new Promise<void>((r) => setTimeout(r, 0)));
    expect((activeDocument.activeElement as HTMLElement).closest("li")?.getAttribute("data-item")).toBe(item);
  });

  it("moves the focus only where closing the sheet left it: not out of another row or a field", () => {
    const field = document.createElement("input");
    const root = document.createElement("div");
    root.className = "rz-app";
    const opener = document.createElement("button");
    const otherRow = document.createElement("button");
    document.body.append(field, root, opener, otherRow);
    const focused = (el: HTMLElement) => {
      el.tabIndex = -1;
      el.focus();
      return mayMove(document, opener);
    };
    expect(focused(root)).toBe(true);
    expect(focused(opener)).toBe(true);
    expect(focused(field)).toBe(false);
    expect(focused(otherRow)).toBe(false);
    otherRow.blur();
    expect(mayMove(document, opener)).toBe(true);
    for (const el of [field, root, opener, otherRow]) el.remove();
  });

  it("folds the other used stores under 'More stores' when there are many, and opens it for a choice inside", async () => {
    const many = STORES.replace(
      "## Prices",
      ["S1", "S2", "S3", "S4", "S5"].map((n) => `## ${n}\n- Distance: 9 km\n`).join("\n") + "\n## Prices",
    );
    mount({ stores: many });
    await byStore();
    await click(g.root.querySelector(".rz-ek-preis"));
    const fold = g.root.querySelector<HTMLDetailsElement>(".rz-fenster .rz-kaufen-mehr")!;
    expect(fold.textContent).toContain("More stores");
    expect(radioRows(fold).map(rowLabel)).toEqual(["S1", "S2", "S3", "S4", "S5"]);
    // the rows in front of the fold: "Automatic" and the stops of the plan
    const front = radioRows(group()!).filter((b) => !fold.contains(b));
    expect(front.map(rowLabel)).toEqual(["Automatic", "Lidl", "Aldi"]);
  });

  it("offers nothing where the page cannot write", async () => {
    mount({ readOnly: true });
    await byStore();
    await click(g.root.querySelector(".rz-ek-preis"));
    expect(group()).toBeNull();
  });
});
