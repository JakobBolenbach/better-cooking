// @vitest-environment jsdom
// What counts as opening the shopping plan for the automatic fetch (#238, ADR 0012 "When"): the tap on "Plan" on the shopping list, and
// nothing else. Back and Esc, a re-render of the list, and the plan page itself never start it.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { SubPage } from "../src/ui/subPages";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import { useGuide } from "./setupHarness";

const g = useGuide();

const prices = (): { api: PricesApi; auto: ReturnType<typeof vi.fn> } => {
  const auto = vi.fn(async () => undefined);
  return {
    auto,
    api: {
      state: () => IDLE,
      subscribe: () => () => undefined,
      run: async () => undefined,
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

const STORES = `# Stores

## Aldi
- Distance: 3 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Aldi | Milch |  | 0.99 | 1 l |  |  |  | manual |
`;

function Shopping(p: { api: PricesApi; pages: string[]; stores?: string }) {
  const ui = useShoppingUi();
  return h(SubPage, {
    page: "shopping",
    shopping: "# Shopping list\n\n- [ ] 1 l Milch\n",
    shoppingUi: ui,
    shopPlanUi: useShopPlanUi(),
    priceComparison: true,
    stores: p.stores ?? "",
    prices: p.api,
    onPage: (page: string) => void p.pages.push(page),
    onBack: () => p.pages.push("back"),
    onShoppingEdit: () => Promise.resolve(true),
  } as never);
}

const planButton = () =>
  [...g.root.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Plan") as HTMLElement;

describe("opening the plan", () => {
  it("the tap on Plan opens the plan page and asks for one automatic try", () => {
    const { api, auto } = prices();
    const pages: string[] = [];
    void act(() => render(h(Shopping, { api, pages }), g.root));
    expect(auto).not.toHaveBeenCalled();
    void act(() => planButton().click());
    expect(pages).toEqual(["shopPlan"]);
    expect(auto).toHaveBeenCalledTimes(1);
  });
  it("showing the shopping list, or drawing it again, asks for nothing", () => {
    const { api, auto } = prices();
    void act(() => render(h(Shopping, { api, pages: [] }), g.root));
    void act(() => render(h(Shopping, { api, pages: [] }), g.root));
    expect(auto).not.toHaveBeenCalled();
  });
  it("without the fetcher the plan still opens", () => {
    const pages: string[] = [];
    void act(() => render(h(Shopping, { api: undefined as never, pages }), g.root));
    void act(() => planButton().click());
    expect(pages).toEqual(["shopPlan"]);
  });
  it("with a plan to show, one tap on the plan line asks for one try and drawing the list asks for none", () => {
    const { api, auto } = prices();
    const pages: string[] = [];
    void act(() => render(h(Shopping, { api, pages, stores: STORES }), g.root));
    void act(() => render(h(Shopping, { api, pages, stores: STORES }), g.root));
    const line = g.root.querySelector<HTMLElement>(".rz-ek-planzeile");
    expect(line).not.toBeNull();
    expect(planButton()).toBeUndefined();
    expect(auto).not.toHaveBeenCalled();
    void act(() => line!.click());
    expect(pages).toEqual(["shopPlan"]);
    expect(auto).toHaveBeenCalledTimes(1);
  });
});
