// @vitest-environment jsdom
// The short page "Shopping plan" (#647): the sentence and the one total on top, the action that opens the list by store, the variants one level deeper,
// compact rows that open the price sheet, the parts of the total behind a tap, and no new fetch. Self-written notes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "preact";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { SubPage } from "../src/ui/subPages";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { LocalStore } from "../src/localStore";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { PriceCatalog, RegularRow } from "../src/priceCatalog";
import { Breakdown } from "../src/ui/shopPlanTotal";
import { StateNotes } from "../src/ui/shopPlanParts";
import type { PlanView } from "../src/shopPlanView";
import { useAppKeyboard, type AppKeyboard } from "../src/ui/appKeyboard";
import { useGuide } from "./setupHarness";
import { checkedRows, radioRow, radioRows, rowLabel } from "./buyAtRows";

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
  catalogs?: Record<string, string>;
  minSaving?: number;
  storeCost?: number;
  page?: "shopPlan" | "shopping";
  onEdit?: (edit: unknown) => Promise<boolean>;
}) {
  const ui = useShoppingUi(p.sortStore);
  return h(SubPage, {
    page: p.page ?? "shopPlan",
    shopping: p.list ?? LIST,
    stores: p.stores ?? STORES,
    catalogs: p.catalogs,
    shoppingUi: ui,
    shopPlanUi: useShopPlanUi(),
    priceComparison: true,
    prices: p.api,
    settings: {
      settings: () => ({
        ...DEFAULTS,
        shopMaxStores: p.shopMax ?? 3,
        shopMinSaving: p.minSaving ?? 1,
        shopKmCost: 0,
        shopStoreCost: p.storeCost ?? 0,
      }),
    },
    onStoresEdit: p.onEdit ?? (() => Promise.resolve(true)),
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

const BRANCH =
  "\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
const loud = () => [...g.root.querySelectorAll(".rz-knopf-haupt")];
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

describe("the top of the page", () => {
  it("says it in one sentence with one total, the same as the plan line of the list", () => {
    mount();
    // the pick of the minimum saving (1 EUR per extra store) is one store: the second saves only 0,50
    expect(q(".rz-sp-satz")?.textContent).toBe("1 store is enough: 2 stores save only €0.50.");
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("€3.00");
    expect(q(".rz-sp-anzahl")?.textContent).toBe("3 of 3 items with a price");
    expect(g.root.querySelectorAll(".rz-sp-gesamt-summe")).toHaveLength(1);
  });

  it("only the sentence and the total are the live region, not the disclosure or the button", () => {
    mount();
    const live = q(".rz-sp-rat [role=status]")!;
    expect(live.contains(q(".rz-sp-satz"))).toBe(true);
    expect(live.contains(q(".rz-sp-gesamt-summe"))).toBe(true);
    expect(live.querySelector("details, button")).toBeNull();
  });

  it("has no breakdown to open while the items are the whole cost", () => {
    mount();
    expect(q(".rz-sp-woraus")).toBeNull();
  });

  it("opens the full cost on a tap: the items (the top total), the extra stores, the plan total; the lines add up", async () => {
    mount({ minSaving: 0, storeCost: 0.2 });
    const d = q(".rz-sp-woraus") as HTMLDetailsElement;
    expect(d.open).toBe(false);
    const items = [...d.querySelectorAll(".rz-sp-aufschluss li")].map((li) => li.textContent);
    expect(items).toEqual(["Items in the plan €2.50", "Extra stores €0.20", "Plan total €2.70"]);
    // the top number is the plan total (rule 3 of ADR 0016), the last line of the breakdown
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("€2.70");
  });
});

describe("one number on the plan page, the pressed variant and the list", () => {
  it("is the plan total with its extra store cost: the top, the pressed button and the plan line of the list agree", async () => {
    // 2 stores at 2,50 and 0,20 for the extra store: the number that ranks the variants is 2,70
    mount({ minSaving: 0, storeCost: 0.2 });
    const top = q(".rz-sp-gesamt-summe")?.textContent;
    const pressed = q(".rz-sp-variante[aria-pressed=true] .rz-sp-variante-kopf")?.textContent;
    expect(top).toBe("€2.70");
    expect(pressed).toBe("2 stores: €2.70");
    const count = q(".rz-sp-anzahl")?.textContent;
    expect(count).toBe("3 of 3 items with a price");
    void act(() => render(null, g.root));
    mount({ minSaving: 0, storeCost: 0.2, page: "shopping" });
    expect(q(".rz-ek-planzeile")?.textContent).toBe(
      "Plan: Penny + Kaufland · €2.70 · 3 of 3 with a price · incl. €0.20 for extra stores",
    );
  });
});

describe("one primary button on the page", () => {
  it("is 'Go to the list by store' while the fetch bar asks for nothing", async () => {
    mount();
    await flush();
    expect(loud().map((b) => b.textContent)).toEqual(["Go to the list by store"]);
  });

  it("is a neutral button while the fetch bar asks for a fetch, and the fetch button is the one", async () => {
    mount({ stores: STORES.replace("\n## Prices", `${BRANCH}\n## Prices`) });
    await flush();
    expect(loud().map((b) => b.textContent)).toEqual(["Fetch prices"]);
    const go = q("[data-go-list]")!;
    expect(go.classList.contains("rz-knopf")).toBe(true);
    expect(go.classList.contains("rz-knopf-haupt")).toBe(false);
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
    expect(g.root.querySelectorAll(".rz-sp-variante")).toHaveLength(2);
  });

  it("the disclosure is called 'Choose stores' where there is no variant to choose", () => {
    mount({ shopMax: 1 });
    expect(q(".rz-sp-optionen summary")?.textContent).toBe("Choose stores");
  });

  it("still choose the plan: the sentence, the total and the sections follow, and the sentence is advice that says how to change it back", async () => {
    mount();
    expect(g.root.querySelectorAll(".rz-sp-laden")).toHaveLength(1);
    await click(variants()[1]);
    expect(variants().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(g.root.querySelectorAll(".rz-sp-laden")).toHaveLength(2);
    expect(q(".rz-sp-satz")?.textContent).toBe(
      '1 store would be enough: 2 stores save only €0.50. Change it under "Other options".',
    );
    expect(q(".rz-sp-gesamt-summe")?.textContent).toBe("€2.50");
  });

  it("the mode 'Only these stores' says which stores the user decided on", async () => {
    mount();
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    expect(q(".rz-sp-satz")?.textContent).toBe("You shop only at Penny and Kaufland.");
  });

  it("is open, with the hint, when the mode is 'Only these stores' and no store is ticked", async () => {
    mount();
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    for (const b of [...g.root.querySelectorAll<HTMLInputElement>(".rz-sp-wahl input:checked")]) await click(b);
    expect(g.root.querySelectorAll(".rz-sp-wahl input:checked")).toHaveLength(0);
    expect((q(".rz-sp-optionen") as HTMLDetailsElement).open).toBe(true);
    expect(q(".rz-sp-optionen")?.nextElementSibling?.textContent).toBe("Pick at least one store.");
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

  it("open the price sheet on a tap", async () => {
    mount({ shopMax: 1 });
    expect(q(".rz-preis-blatt")).toBeNull();
    await click(q("[data-sp-row]"));
    expect(q(".rz-preis-blatt")).not.toBeNull();
    expect(q("[role=dialog], .rz-modal")?.textContent).toContain("Price at Penny");
  });

  it("close the sheet when the plan is worked out again (a changed list)", async () => {
    const sortStore = fake();
    const { api } = prices();
    const pages: string[] = [];
    await act(() => render(h(Plan, { pages, sortStore, api, shopMax: 1 }), g.root));
    await click(q("[data-sp-row]"));
    expect(q(".rz-preis-blatt")).not.toBeNull();
    await act(() => render(h(Plan, { pages, sortStore, api, shopMax: 1, list: `${LIST}- [ ] Salz\n` }), g.root));
    expect(q(".rz-preis-blatt")).toBeNull();
  });
});

describe("the sheet of a row and Esc", () => {
  it("Esc closes the price sheet of the plan page through the App's keyboard layer", async () => {
    const closed: unknown[] = [];
    const root = createRef<HTMLDivElement>();
    const none = { open: false, close: () => undefined };
    const keyboard = {
      root,
      searchRef: createRef<HTMLInputElement>(),
      page: "shopPlan",
      goPage: () => undefined,
      leave: () => undefined,
      slash: () => undefined,
      attempt: none,
      dialog: { ...none, guard: { current: null } },
      news: none,
      view: none,
      import: none,
      timers: none,
      cooking: { state: null, recipe: undefined, close: () => undefined, stepTo: () => undefined },
      recipe: none,
      shoppingUi: { sheet: { store: "Penny", item: 0 }, setSheet: (v: unknown) => closed.push(v) },
      openRowShown: false,
      planUi: { dialog: null, undo: null },
      cardsUi: { shown: null, dialog: null, close: () => undefined },
      settingsBack: null,
      receiptsBack: null,
      storesUi: { form: null },
      onClearSearch: () => undefined,
    } as unknown as AppKeyboard;
    const Host = () => {
      useAppKeyboard(keyboard);
      return h("div", { ref: root, tabIndex: 0 });
    };
    await act(() => render(h(Host, {}), g.root));
    await act(() => {
      root.current?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(closed).toEqual([null]);
  });
});

describe("the sheet stays when only a note changes", () => {
  it("a price note written during the automatic fetch (new notes, same list) does not close it", async () => {
    const sortStore = fake();
    const { api } = prices();
    const pages: string[] = [];
    await act(() => render(h(Plan, { pages, sortStore, api, shopMax: 1, catalogs: {} }), g.root));
    await click(q("[data-sp-row]"));
    expect(q(".rz-preis-blatt")).not.toBeNull();
    await act(() => render(h(Plan, { pages, sortStore, api, shopMax: 1, catalogs: {} }), g.root));
    expect(q(".rz-preis-blatt")).not.toBeNull();
  });
});

describe("state warnings", () => {
  it("are one hint box with a list of the warnings", () => {
    mount();
    void act(() =>
      render(
        h(StateNotes, {
          view: { invalidToday: true, damaged: ["Lidl"], searchFailed: ["Aldi"] } as unknown as PlanView,
        }),
        g.root,
      ),
    );
    const box = q("[data-sp-state]")!;
    expect(box.classList.contains("rz-hinweis")).toBe(true);
    expect(box.querySelectorAll("li")).toHaveLength(3);
    expect(box.textContent).toContain("Lidl");
  });
  it("says nothing about a store without prices (#658)", () => {
    mount({ stores: STORES.replace("## Penny\n", "## Penny\n\n## Lidl\n") });
    expect(q("[data-sp-state]")).toBeNull();
    expect(g.root.textContent).not.toMatch(/Keine Preise für deine Artikel|No prices noted for your items/);
  });
});

describe("state warnings and the fetch bar", () => {
  it("names a store without prices in the bar only, the page's state box does not say it", async () => {
    mount({ stores: STORES.replace("\n## Prices", `${BRANCH}\n## Prices`) });
    await flush();
    expect(q(".rz-holen")?.textContent).toMatch(/Aldi/);
    expect(q("[data-sp-state]")?.textContent ?? "").not.toMatch(/Aldi/);
  });
});

describe("the estimate in the breakdown", () => {
  const view = (over: Partial<PlanView>): PlanView =>
    ({
      priceSum: 3,
      total: 3,
      shown: 3.99,
      estimated: 0.99,
      boughtEstimated: 0,
      elsewhere: 0,
      storeCost: 0,
      travelCost: 0,
      travelCounted: true,
      missingLeftOut: 0,
      variants: [],
      noDistance: [],
      withDistance: 0,
      ...over,
    }) as PlanView;
  const lines = (v: PlanView) => {
    void act(() => render(h(Breakdown, { view: v }), g.root));
    return [...g.root.querySelectorAll(".rz-sp-aufschluss li")].map((li) => li.textContent);
  };
  it("stays visible where the rest is 'not bought' (the line does not say it is an estimate)", () => {
    expect(lines(view({}))).toEqual([
      "Items in the plan €3.00",
      "Not bought €0.99",
      "of which estimated €0.99",
      "Plan total €3.99",
    ]);
  });
  it("is left out where the price not known is an estimate by its nature and the whole of the line", () => {
    expect(lines(view({ fullRange: true }))).toEqual([
      "Items in the plan €3.00",
      "Price unknown €0.99",
      "Plan total €3.99",
    ]);
  });
  it("names a real price of another store beside the estimate", () => {
    const elsewhereAt = { items: 1, stores: ["Penny"] };
    expect(lines(view({ shown: 5.99, elsewhere: 2, elsewhereAt, fullRange: true }))).toEqual([
      "Items in the plan €3.00",
      "Price unknown €2.99",
      "of which €2.00 at the price of Penny, of which estimated €0.99",
      "Plan total €5.99",
    ]);
  });
});

describe("a mixed buy in the sheet", () => {
  const reg = (product: string, id: string, price: number, amount: string): RegularRow => ({
    brand: "",
    product,
    id,
    price,
    amount,
    unitPrice: "",
    seen: "2026-12-01",
    kind: "regular",
    page: "",
  });
  const catalog: PriceCatalog = {
    header: {
      chain: "aldi-nord",
      fetched: "2026-12-01T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      sources: [],
      misses: [],
    },
    offers: [],
    regular: [reg("Puderzucker Gross", "p1", 1.49, "500 g"), reg("Puderzucker Klein", "p2", 0.99, "250 g")],
  };
  it("shows the packs in the sheet, not in the row", async () => {
    mount({
      stores: `# Stores\n${BRANCH}`,
      list: "# Shopping list\n\n- [ ] 750 g Puderzucker\n",
      catalogs: { "aldi-nord": formatCatalog(catalog, "Aldi", "en") },
    });
    const row = q("[data-sp-row]")!;
    expect(row.querySelector(".rz-sp-name")?.textContent).toContain("Puderzucker");
    expect(row.hasAttribute("data-parts")).toBe(true);
    expect(q(".rz-sp-teile")).toBeNull();
    await click(row);
    const parts = [...g.root.querySelectorAll(".rz-preis-blatt .rz-sp-teil")];
    expect(parts.map((x) => x.querySelector(".rz-sp-name")?.textContent)).toEqual(["1 × 500 g", "1 × 250 g"]);
    expect(g.root.querySelector(".rz-preis-blatt .rz-sp-teil button")).toBeNull();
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

describe("the store of an item chosen by hand (#659)", () => {
  const WITH_LIDL = STORES.replace("## Kaufland", "## Lidl\n- Distance: 4 km\n\n## Kaufland");
  const PIN = (store: string) =>
    `\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Mehl | ${store} |  | buy here |\n`;

  it("goes to a store without a price for it: the plan visits the store, says so, and lists the item with the items without a price", () => {
    mount({ stores: WITH_LIDL + PIN("Lidl"), shopMax: 1 });
    const lidl = [...g.root.querySelectorAll(".rz-sp-laden")].find((x) => /Lidl/.test(x.textContent ?? ""))!;
    expect(lidl.textContent).toContain("Only items without a price that you chose to buy here.");
    expect(g.root.querySelector(".rz-sp-fehlt")?.textContent).toContain("Mehl");
  });

  it("says in the head why the store is in the plan, with a way back to Automatic that writes the removal (#690)", async () => {
    const onEdit = vi.fn(async () => true);
    mount({ stores: WITH_LIDL + PIN("Lidl"), shopMax: 1, onEdit });
    const why = q(".rz-sp-grund")!;
    expect(why.textContent).toContain("Lidl is in the plan because you want to buy Mehl there.");
    await click(why.querySelector("button"));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith({
      kind: "pin",
      edit: { kind: "removeMany", pins: [{ item: "Mehl", store: "Lidl" }] },
    });
  });

  it("shows a choice for a store that cannot be used once, as not taking effect, with the same way back (#690)", async () => {
    const onEdit = vi.fn(async () => true);
    mount({ stores: STORES + PIN("Nowhere"), onEdit });
    const dead = [...g.root.querySelectorAll(".rz-sp-grund-tot")];
    expect(dead).toHaveLength(1);
    expect(dead[0].textContent).toContain("1 store choice has no effect");
    expect(dead[0].textContent).toContain("Nowhere: Mehl, no store and no chain of that name");
    expect(q(".rz-sp-grund:not(.rz-sp-grund-tot)")).toBeNull();
    await click(dead[0].querySelector(".rz-sp-grund-tot button"));
    expect(onEdit).toHaveBeenCalledWith({
      kind: "pin",
      edit: { kind: "removeMany", pins: [{ item: "Mehl", store: "Nowhere" }] },
    });
  });

  it("opens from the item without a price on the plan page: the sheet has only 'Buy at', a tap writes the pin and closes it", async () => {
    const onEdit = vi.fn(async () => true);
    mount({ stores: WITH_LIDL + PIN("Lidl"), shopMax: 1, onEdit });
    await click(q(".rz-sp-fehlt button"));
    // the visible words of the line stay its name; the hint to choose a store is a description, not a new name
    const line = [...g.root.querySelectorAll<HTMLElement>(".rz-sp-fehlt button")].find((b) =>
      /Mehl/.test(b.textContent ?? ""),
    )!;
    expect(line.hasAttribute("aria-label")).toBe(false);
    expect(g.root.querySelector(`#${line.getAttribute("aria-describedby")}`)?.textContent).toBe("Choose the store");
    expect(line.textContent).toContain("Mehl");
    await click(
      [...g.root.querySelectorAll<HTMLElement>(".rz-sp-fehlt button")].find((b) => /Mehl/.test(b.textContent ?? "")),
    );
    const sheet = q(".rz-fenster")!;
    expect(sheet.textContent).toContain("Mehl");
    // Penny and Kaufland price flour: the sheet does not claim that no price is known
    expect(sheet.textContent).toContain(
      "No price at Lidl. Counted with: usual price, approx. €1.25. Penny would have €1.00.",
    );
    expect(sheet.textContent).not.toContain("No price is known");
    expect(checkedRows(sheet)).toEqual(["Lidl"]);
    await click(radioRow(sheet, "Automatic"));
    expect(onEdit).toHaveBeenLastCalledWith({ kind: "pin", edit: { kind: "remove", item: "Mehl", store: "Lidl" } });
    expect(q(".rz-fenster")).toBeNull();
  });

  it("is in the sheet of a priced line on the page, with the other stores after the stops", async () => {
    mount({ stores: WITH_LIDL, shopMax: 1 });
    await click(q("[data-sp-row]"));
    const names = radioRows(q(".rz-fenster")!).map(rowLabel);
    expect(names[0]).toBe("Automatic");
    expect(names[1]).toBe("Penny");
    expect(names).toContain("Lidl");
    expect(names).toContain("Kaufland");
  });
});
