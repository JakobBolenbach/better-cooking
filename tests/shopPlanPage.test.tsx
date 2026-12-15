// @vitest-environment jsdom
// The page "Shopping plan" (#238): plan per store with subtotals and total, the switch to chosen stores, the empty states and the writes it
// does not do. Self-written notes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { useState } from "preact/hooks";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { PriceSheetRef } from "../src/ui/shoppingUi";
import { useGuide } from "./setupHarness";
import { formatCatalog } from "../src/priceCatalogWrite";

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
  const settings = { ...DEFAULTS, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0, ...over };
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
    expect(g.root.querySelector(".rz-sp-gesamt-summe")?.textContent).toBe("€2.18");
    expect(g.root.querySelector(".rz-sp-anzahl")?.textContent).toBe("2 of 3 items with a price");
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
    expect(g.root.querySelector(".rz-sp-gesamt-summe")?.textContent).toBe("€2.59");
  });

  it("names the number of stores in the mode label from the settings", () => {
    mount(LIST, STORES, { shopMaxStores: 2 });
    expect(text()).toContain("Best plan (at most 2 stores)");
  });

  it("asks for a place or a store when the Stores note has neither, and leads to Stores & prices", async () => {
    const onStores = mount(LIST, "");
    expect(text()).toContain("The shopping plan still needs your place or a store.");
    expect(text()).not.toContain("No stores yet");
    await click(g.root.querySelector("[data-needs-input] button"));
    expect(onStores).toHaveBeenCalledOnce();
  });

  it("sends the hint's button to the place block when the host says where", async () => {
    const onNear = vi.fn();
    const Page = () =>
      h(ShopPlanPage, {
        shopping: LIST,
        stores: "",
        settings: { ...DEFAULTS },
        ui: useShopPlanUi(),
        onStores: () => undefined,
        onNear,
        onBack: () => undefined,
      });
    await act(() => render(h(Page, {}), g.root));
    await click(g.root.querySelector("[data-needs-input] button"));
    expect(onNear).toHaveBeenCalledOnce();
  });

  it('leads from the price bar\'s hint "Enter your place" to the place block, or to the Stores page without one', async () => {
    const prices: PricesApi = {
      state: () => IDLE,
      subscribe: () => () => undefined,
      run: () => Promise.resolve(),
      cancel: () => undefined,
      confirmed: () => true,
      confirm: () => undefined,
      chainsInUse: () => [],
      autoOn: () => false,
      autoStored: () => undefined,
      setAuto: () => undefined,
      auto: () => Promise.resolve(),
    };
    const stores =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | auto |\n";
    const onStores = vi.fn();
    const onNear = vi.fn();
    const draw = (near?: () => void) => {
      const Page = () =>
        h(ShopPlanPage, {
          shopping: LIST,
          stores,
          prices,
          settings: { ...DEFAULTS },
          ui: useShopPlanUi(),
          onStores,
          onNear: near,
          onBack: () => undefined,
        });
      return act(() => render(h(Page, {}), g.root));
    };
    const place = () => [...g.root.querySelectorAll("button")].find((b) => b.textContent === "Enter your place");
    await draw(onNear);
    await click(place());
    expect(onNear).toHaveBeenCalledOnce();
    expect(onStores).not.toHaveBeenCalled();
    await act(() => render(null, g.root));
    await draw();
    await click(place());
    expect(onStores).toHaveBeenCalledOnce();
  });

  it("explains an empty Stores note that has a place, without the hint", async () => {
    const onStores = mount(LIST, '---\nplace: "Köln"\nplace-coordinates: [50.94, 6.96]\n---\n# Stores\n');
    expect(text()).toContain("Your place is set, but there are no stores yet");
    expect(g.root.querySelector("[data-needs-input]")).toBeNull();
    await click(g.root.querySelector(".rz-leer button"));
    expect(onStores).toHaveBeenCalledOnce();
  });

  it("explains missing prices, and an empty list without a link", () => {
    mount(LIST, "## Lidl\n- Distance: 1 km\n");
    expect(text()).toContain("No prices yet. ");
    expect(text()).not.toContain("itself");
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
    expect(text()).toContain("Für den Einkaufsplan fehlt noch dein Ort oder ein Laden.");
    mount(LIST, '---\nort: "Köln"\nort-koordinaten: [50.94, 6.96]\n---\n# Läden\n');
    expect(text()).toContain("Dein Ort ist eingetragen, aber noch keine Läden.");
    mount(LIST, "## Lidl\n- Distance: 1 km\n");
    expect(text()).toContain("Noch keine Preise. ");
    mount("- [ ] Kaviar\n", STORES);
    expect(text()).toContain("Mögliche Gründe: kein Preis, nur abgelaufene Angebote");
    expect(text()).not.toContain("Preisabruf");
  });
});

describe("page Shopping plan, notes", () => {
  it("says nothing about distances when no store has one", () => {
    mount(LIST, STORES.replace(/- Distance: \d km\n/g, ""));
    expect(text()).not.toContain("No distances");
    expect(text()).toContain("2 of 3 items with a price");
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

describe("page Shopping plan, fetched prices", () => {
  const note = (rows: string[], extra = "") =>
    [
      "---",
      "better-cooking: fetched-prices",
      "chain: aldi-nord",
      "offers: 0",
      `regular: ${rows.length}`,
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
      ...rows,
      extra,
    ].join("\n");
  const CATALOG = note([
    "| Vollmilch 3,5% | 0.95 | 1 l | 2026-12-01 | regular | m1 |",
    "| Weizenmehl Type 405 | 0.89 | 1 kg | 2026-12-01 | earlier | f1 |",
  ]).replace("| earlier | f1 |", "| regular | f1 |");
  const NO_PRICES =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n\n## Lidl\n- Place: Köln\n";

  const mountFetched = (stores: string, catalogs: Record<string, string>) => {
    const onEdit = vi.fn(async () => "written");
    // The App holds the sheet's state (it is a layer for Esc); the test holds it here.
    const Page = () => {
      const [sheet, onSheet] = useState<PriceSheetRef | null>(null);
      return h(ShopPlanPage, {
        shopping: LIST,
        stores,
        catalogs,
        onEdit,
        settings: { ...DEFAULTS, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0 },
        ui: useShopPlanUi(),
        sheet,
        onSheet,
        onStores: () => undefined,
        onBack: () => undefined,
      });
    };
    void act(() => render(h(Page, {}), g.root));
    return onEdit;
  };
  const button = (label: string) =>
    [...g.root.querySelectorAll<HTMLElement>(".rz-preis-blatt .rz-sp-wahlzeile button")].find(
      (b) => b.textContent === label,
    );
  /** A tap on the first row opens the sheet with the line's details and actions. */
  const openRow = () => click(g.root.querySelector("[data-sp-row]"));

  it("plans from a fetched note alone, names the product in the sheet of a row and says for how many items prices are known", async () => {
    mountFetched(NO_PRICES, { "aldi-nord": CATALOG });
    expect(text()).toContain("Buy at Aldi");
    // the row is compact: name and price; the product is in the sheet a tap opens
    expect(g.root.querySelector(".rz-sp-produkt")).toBeNull();
    await openRow();
    expect(g.root.querySelector(".rz-preis-blatt .rz-sp-produkt")?.textContent).toBe("Vollmilch 3,5%");
    expect(text()).toContain("Prices known for 2 of 3 items");
    expect(text()).toContain("Kaviar: no price yet");
  });

  it("writes 'Not this product' and 'Always this one' to the Stores note", async () => {
    const onEdit = mountFetched(NO_PRICES, { "aldi-nord": CATALOG });
    await openRow();
    await click(button("Not this product"));
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "choice",
      edit: { kind: "set", item: "Milch", store: "Aldi Nord", product: "Vollmilch 3,5%", choice: "no" },
    });
    expect(g.root.querySelector(".rz-preis-blatt")).toBeNull(); // a tap on a choice closes the sheet
    await openRow();
    await click(button("Always this one"));
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "choice",
      edit: { kind: "set", item: "Milch", store: "Aldi Nord", product: "Vollmilch 3,5%", choice: "yes" },
    });
  });

  it("offers to take a 'Not this product' back, with the product named", async () => {
    const onEdit = mountFetched(NO_PRICES, { "aldi-nord": CATALOG });
    expect(g.root.querySelector(".rz-plan-rueckgaengig")).toBeNull();
    await openRow();
    await click(button("Not this product"));
    const bar = g.root.querySelector<HTMLElement>(".rz-plan-rueckgaengig");
    expect(bar?.textContent).toContain("Vollmilch 3,5%");
    await click(bar?.querySelector<HTMLElement>("button"));
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "choice",
      edit: { kind: "remove", item: "Milch", store: "Aldi Nord", product: "Vollmilch 3,5%" },
    });
    expect(g.root.querySelector(".rz-plan-rueckgaengig")).toBeNull();
  });

  it("shows a choice of the user as set and takes it back on a tap", async () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Aldi | Vollmilch 3,5% | yes |\n";
    const onEdit = mountFetched(NO_PRICES + choices, { "aldi-nord": CATALOG });
    await openRow();
    const set = [...g.root.querySelectorAll<HTMLElement>(".rz-preis-blatt .rz-sp-wahlzeile button")].find(
      (b) => b.getAttribute("aria-pressed") === "true",
    );
    expect(set?.textContent).toContain("your choice");
    await click(set);
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "choice",
      edit: { kind: "remove", item: "Milch", store: "Aldi Nord", product: "Vollmilch 3,5%" },
    });
  });

  it("shows the day a fetched offer was fetched next to its end day", async () => {
    const day = (n: number): string => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const offer = CATALOG.replace("offers: 0", "offers: 1")
      .replace("---\n# Aldi", `fetched: ${day(0)}T10:00\nweek: ${day(-1)}..${day(5)}\n---\n# Aldi`)
      .replace(
        "| Product | Price | From | Until | Id |\n| --- | --- | --- | --- | --- |\n",
        `| Product | Price | Amount | From | Until | Id |\n| --- | --- | --- | --- | --- | --- |\n| Vollmilch 3,5% | 0.79 | 1 l | ${day(-1)} | ${day(5)} | o1 |\n`,
      );
    mountFetched(NO_PRICES, { "aldi-nord": offer });
    await openRow();
    expect(text()).toMatch(/offer until [^·]+ · as of \d/); // a regular price keeps "seen"; an offer says when it was fetched
  });

  it("says a note is damaged, and has no product lines from it", () => {
    mountFetched(NO_PRICES, { "aldi-nord": CATALOG.replace("regular: 2", "regular: 9") });
    expect(text()).toContain("Aldi Nord: prices note damaged");
    expect(text()).not.toContain("are damaged");
    expect(g.root.querySelector(".rz-sp-produkt")).toBeNull();
  });

  it("looks as before without a fetched note: no product line, no actions, no coverage line", () => {
    mount(LIST, STORES);
    expect(g.root.querySelector(".rz-sp-produkt, .rz-sp-wahlzeile, .rz-sp-bekannt")).toBeNull();
  });
});

describe("page Shopping plan: notes about the route", () => {
  const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
  const PRICES =
    "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
  const FRONT = "---\nplace: 50667 Musterstadt\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n";
  const mountWith = (stores: string, catalogs?: Record<string, string>) => {
    const settings = { ...DEFAULTS, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0 };
    const Page = () =>
      h(ShopPlanPage, {
        shopping: "# List\n\n- [ ] 1 l Milch\n",
        stores,
        settings,
        ui: useShopPlanUi(),
        onStores: () => undefined,
        onBack: () => undefined,
        ...(catalogs ? { catalogs } : {}),
      });
    void act(() => render(h(Page, {}), g.root));
  };
  it("a store without a position that has a hand distance says its drive is counted; one without does not", () => {
    const stores = `${FRONT}# Stores\n\n## Corner shop\n- Distance: 3 km\n\n## Branches\n\n${HEAD}\n## Prices\n\n${PRICES}| Corner shop | Milch |  | 1.00 | 1 l |  |  |  | manual |\n`;
    mountWith(stores);
    expect(text()).toContain("no position known, not on the route");
    expect(text()).toContain("counted with your distance entry");
    expect(text()).not.toContain("The drive there is not counted");
    void act(() => render(null, g.root));
    mountWith(stores.replace("- Distance: 3 km\n", ""));
    expect(text()).toContain("The drive there is not counted");
    expect(text()).not.toContain("distance entry");
  });
  it("the price market is said only where the route and a stop are shown", () => {
    const rows = `${HEAD}| Penny | Penny Nord | Weg 1 | 50.95000, 6.96000 | 100001 | ja |\n| Penny | Penny Fern | Weg 2 | 50.99000, 6.96000 | 100002 | ja |\n`;
    const note = (front: string) => `${front}# Stores\n\n## Branches\n\n${rows}\n## Prices\n\n${PRICES}`;
    const penny = formatCatalog(
      {
        header: {
          chain: "penny",
          format: "chain",
          market: "100002",
          fetched: "2026-12-01T10:00",
          week: { from: "2026-11-30", until: "2026-12-06" },
          sources: [],
          misses: [],
        },
        offers: [],
        regular: [
          {
            product: "Vollmilch",
            brand: "",
            price: 1,
            amount: "1 l",
            unitPrice: "",
            seen: "2026-12-01",
            kind: "regular",
            id: "m1",
            page: "",
          },
        ],
      },
      "Penny",
      "en",
    );
    mountWith(note(FRONT), { penny: penny });
    expect(text()).toContain("Prices of Penny Fern");
    void act(() => render(null, g.root));
    mountWith(note(""), { penny: penny });
    expect(text()).not.toContain("Prices of Penny Fern");
  });
});
