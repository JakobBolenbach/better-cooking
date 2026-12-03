// @vitest-environment jsdom
// The page "Shopping plan" says why a line has no price and, once, why there is no reference price (#342, ADR 0012 D9). Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import { formatCatalog } from "../src/priceCatalogWrite";
import { useGuide } from "./setupHarness";

const g = useGuide();

const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 Zweig Thymian\n- [ ] 2 TL Zimt\n";
const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny | | | | yes |\n";
const row = (product: string, amount: string) => ({
  product,
  brand: "",
  price: 1,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular" as const,
  id: product,
  page: "",
});
const PENNY = formatCatalog(
  {
    header: { chain: "penny", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [] },
    offers: [],
    regular: [row("Vollmilch", "1 l"), row("Zimtstollen", "500 g")],
  },
  "Penny",
  "en",
);

const api = (ticked: boolean, run = vi.fn(() => Promise.resolve())): PricesApi => ({
  state: () => IDLE,
  subscribe: () => () => undefined,
  run,
  cancel: () => undefined,
  confirmed: () => true,
  confirm: () => undefined,
  chainsInUse: () => [],
  autoOn: () => false,
  autoStored: () => undefined,
  setAuto: () => undefined,
  auto: () => Promise.resolve(),
  referenceTicked: () => ticked,
});

const mount = (over: {
  reference: boolean;
  ticked: boolean;
  run?: ReturnType<typeof vi.fn>;
  onSettings?: () => void;
}) => {
  const Page = () =>
    h(ShopPlanPage, {
      shopping: LIST,
      stores: STORES,
      catalogs: { penny: PENNY },
      prices: api(over.ticked, over.run as never),
      settings: { ...DEFAULTS, shopStoreCost: 0, shopKmCost: 0, shopReference: over.reference },
      ui: useShopPlanUi(),
      onStores: () => undefined,
      onSettings: over.onSettings,
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
};
const missing = () => g.root.querySelector(".rz-sp-fehlt")?.textContent ?? "";

describe("the list of items without a price", () => {
  it("says what an offers-only chain gives for a thing no product names, and the nearest product for one the matching refused", () => {
    mount({ reference: false, ticked: false });
    expect(missing()).toContain("Thymian: Penny only fetches offers, none this week is for it");
    expect(missing()).toContain("Zimt: not recognised, similar: “Zimtstollen” at Penny");
    expect(missing()).not.toContain("no price yet");
  });
});

describe("the reference hint", () => {
  it("is shown once above the list when the setting is off; its button opens the setting and fetches nothing", () => {
    const run = vi.fn(() => Promise.resolve());
    const onSettings = vi.fn();
    mount({ reference: false, ticked: false, run, onSettings });
    const hints = g.root.querySelectorAll("[data-reference-hint]");
    expect(hints).toHaveLength(1);
    expect(hints[0].textContent).toContain(
      "Fetch reference prices is off: without a reference price 2 items stay without a price",
    );
    void act(() => (hints[0].querySelector("button") as HTMLElement).click());
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it("says that the device did not allow them, with no button to a setting", () => {
    mount({ reference: true, ticked: false, onSettings: () => undefined });
    const hint = g.root.querySelector("[data-reference-hint]");
    expect(hint?.getAttribute("data-reference-hint")).toBe("unticked");
    expect(hint?.querySelector("button")).toBeNull();
  });

  it("says that they are not fetched yet", () => {
    mount({ reference: true, ticked: true });
    expect(g.root.querySelector("[data-reference-hint]")?.getAttribute("data-reference-hint")).toBe("notFetched");
  });

  it("is not shown without the fetch API (the page cannot know the device's box)", () => {
    const Page = () =>
      h(ShopPlanPage, {
        shopping: LIST,
        stores: STORES,
        catalogs: { penny: PENNY },
        settings: { ...DEFAULTS },
        ui: useShopPlanUi(),
        onStores: () => undefined,
        onBack: () => undefined,
      });
    void act(() => render(h(Page, {}), g.root));
    expect(g.root.querySelector("[data-reference-hint]")).toBeNull();
  });
});
