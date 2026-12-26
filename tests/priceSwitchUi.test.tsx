// @vitest-environment jsdom
// The experimental price comparison in the interface (ADR 0020): the buttons "Plan" and "Stores & prices" only with the setting on, the plan's
// settings and their saved values, the page that falls back to the shopping list, and the way into the purchase history from the settings.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useEffect } from "preact/hooks";
import { SubPage } from "../src/ui/subPages";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { CLOSED_BY_PAGE_CHANGE, type PageClosed } from "../src/ui/pages";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { usePageNav } from "../src/ui/usePageNav";
import { SettingsPage } from "../src/ui/settingsPage";
import { SETTING_SPECS, specsIn } from "../src/settingsSpecs";
import { SETTING_CATEGORY } from "../src/settingsCategories";
import { settingVisible } from "../src/settingsSpec";
import { fakeStore } from "./settingsStoreFake";
import { DEFAULTS } from "../src/settings";
import { migrateSettings } from "../src/migrate";
import { shopSettingsOf } from "../src/shopPlanItems";
import { useGuide } from "./setupHarness";

const g = useGuide();
const labels = () => [...g.root.querySelectorAll("button")].map((b) => b.textContent?.trim());

function Shopping(p: { on?: boolean; cards?: boolean }) {
  const ui = useShoppingUi();
  return h(SubPage, {
    page: "shopping",
    shopping: "# Shopping list\n\n- [ ] 1 l Milch\n",
    shoppingUi: ui,
    shopPlanUi: useShopPlanUi(),
    ...(p.on === undefined ? {} : { priceComparison: p.on }),
    onPage: () => undefined,
    onBack: () => undefined,
    onShoppingEdit: () => Promise.resolve(true),
  } as never);
}

describe("the shopping list", () => {
  it("has no Plan and no Stores & prices button by default or with the setting off", async () => {
    for (const on of [undefined, false]) {
      await act(() => render(h(Shopping, { on }), g.root));
      expect(labels()).not.toContain("Plan");
      expect(labels().some((l) => l?.includes("Stores"))).toBe(false);
    }
  });
  it("has both with the setting on", async () => {
    await act(() => render(h(Shopping, { on: true }), g.root));
    expect(labels()).toContain("Plan");
    expect(labels().some((l) => l?.includes("Stores"))).toBe(true);
  });
});

describe("the view's page", () => {
  const seen: string[] = [];
  function Nav(p: { initial: "stores" | "shopPlan"; on: boolean }) {
    const nav = usePageNav({
      initial: p.initial,
      priceOn: p.on,
      root: { current: null },
      onHint: () => undefined,
      blocked: () => false,
      close: Object.fromEntries(CLOSED_BY_PAGE_CHANGE.map((l) => [l, () => undefined])) as Record<
        PageClosed,
        () => void
      >,
    });
    useEffect(() => void seen.push(nav.page));
    return null;
  }
  it("falls back to the shopping list from a saved price page while the setting is off", async () => {
    seen.length = 0;
    for (const initial of ["stores", "shopPlan"] as const) {
      await act(() => render(null, g.root));
      await act(() => render(h(Nav, { initial, on: false }), g.root));
    }
    expect(new Set(seen)).toEqual(new Set(["shopping"]));
  });
  it("keeps the price page with the setting on", async () => {
    seen.length = 0;
    await act(() => render(h(Nav, { initial: "shopPlan", on: true }), g.root));
    expect(seen).toEqual(["shopPlan"]);
  });
});

describe("the settings", () => {
  const PLAN = [
    "shopMinSaving",
    "shopStoreCost",
    "shopKmCost",
    "shopAppPrices",
    "shopReference",
    "shopOldDays",
    "fetchAuto",
    "storesNote",
    "storesPage",
  ];
  const shown = (over: object) => {
    const st = fakeStore(over);
    return specsIn("shopping")
      .filter((s) => settingVisible(s, st))
      .map((s) => s.id);
  };
  it("hide the plan's settings and keep their saved values while the setting is off", () => {
    const st = fakeStore({ shopKmCost: 0.8 });
    const ids = shown({ shopKmCost: 0.8 });
    expect(ids).toContain("shopExperimental");
    for (const id of PLAN) expect(ids).not.toContain(id);
    expect(st.settings().shopKmCost).toBe(0.8);
    expect(ids).toContain("shoppingList");
    expect(ids).toContain("cardsNote");
  });
  it("do not hold the maximum of stores: it is set on the plan page only (#705), the plan still reads a saved value", () => {
    expect(SETTING_SPECS.some((s) => s.keys.includes("shopMaxStores"))).toBe(false);
    expect(SETTING_CATEGORY.shopMaxStores).toBe("internal");
    const loaded = { ...DEFAULTS, ...migrateSettings({ shopExperimental: true, shopMaxStores: 5 }) };
    expect(shopSettingsOf(loaded).maxStores).toBe(5);
  });
  it("show them with the setting on", () => {
    const ids = shown({ shopExperimental: true });
    for (const id of PLAN) expect(ids).toContain(id);
    expect(SETTING_SPECS.some((s) => s.id === "shopExperimental")).toBe(true);
  });
  it("offer the purchase history next to the receipt import in the shopping settings", async () => {
    const onHistory = vi.fn();
    await act(() =>
      render(
        h(SettingsPage, {
          store: fakeStore(),
          initial: "shopping",
          onStores: () => undefined,
          onReceipts: () => undefined,
          onHistory,
          host: {},
          total: 0,
        } as never),
        g.root,
      ),
    );
    const btn = [...g.root.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Purchase history",
    ) as HTMLElement;
    expect(btn).toBeTruthy();
    await act(() => btn.click());
    expect(onHistory).toHaveBeenCalled();
  });
});
