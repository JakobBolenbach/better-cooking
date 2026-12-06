// @vitest-environment jsdom
// The page "Shopping plan" while the move of the notes is unfinished (ADR 0015, test point "while the move mark is set, the plan shows the hint").
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { useGuide } from "./setupHarness";

const g = useGuide();

const mount = (over: Partial<typeof DEFAULTS>) => {
  const settings = { ...DEFAULTS, shopStoreCost: 0, shopKmCost: 0, ...over };
  const Page = () =>
    h(ShopPlanPage, {
      shopping: "# Shopping list\n\n- [ ] 1 l Milch\n",
      stores: "# Stores\n\n## Lidl\n- Distance: 2 km\n",
      settings,
      ui: useShopPlanUi(),
      onStores: () => undefined,
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
};

describe("page Shopping plan and the move mark", () => {
  it("shows the hint while the mark is set", () => {
    mount({ moveUnfinished: "Preise" });
    expect(g.root.textContent).toContain("A move of your notes is unfinished");
  });

  it("shows no hint without the mark", () => {
    mount({ moveUnfinished: "" });
    expect(g.root.textContent).not.toContain("A move of your notes is unfinished");
  });
});
