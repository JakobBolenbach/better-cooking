// @vitest-environment jsdom
// The page's own hook passes the "comparison was cut" signal on to the view (#690, #691): when the plan without the choices by hand was cut (its stop choice capped, or not every combination of
// stores was checked) the page names neither km nor euro for the choices. Through `usePlanData`, with the comparison run forced to say it was cut.
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { usePlanData } from "../src/ui/usePlanData";
import { resolveSettings } from "../src/shopPrices";
import type { PlanView } from "../src/shopPlanView";
import { AT, HEAD, HOME, LIST, PIN, row } from "./choiceFixture";

const force = { cut: false };

vi.mock("../src/shopPlanChoice", async (original) => {
  const m = await original<typeof import("../src/shopPlanChoice")>();
  return {
    ...m,
    // the notes carry no positions: place the stores as the fixture does, and say the comparison was cut on demand
    planSearches: (...a: Parameters<typeof m.planSearches>) => {
      const [input, ...rest] = a;
      const placed = {
        ...input,
        home: HOME,
        stores: input.stores.map((s) => ({ ...s, at: AT[s.name], stop: { name: s.name } })),
      };
      const pick = m.planSearches(placed, ...rest);
      return (storeCount?: number) => {
        const r = pick(storeCount);
        return force.cut && r.without ? { ...r, cut: true as const } : r;
      };
    },
  };
});

const box = document.createElement("div");
document.body.append(box);
afterEach(() => void act(() => render(null, box)));

const NOTE =
  [
    ...HEAD,
    row("Near", "Milch", 1),
    row("Near", "Brot", 1),
    row("Near", "Knoblauch", 1),
    ...PIN(["Knoblauch", "Far"]),
  ].join("\n") + "\n";

let seen: PlanView | null = null;
function Probe() {
  const data = usePlanData({
    shopping: LIST,
    stores: NOTE,
    catalogs: {},
    today: "2026-12-01",
    settings: resolveSettings({ perStoreCost: 100, perKm: 0.3, minSaving: 0, maxStores: 3 }),
    mode: "atMost",
    picked: null,
    storeCount: undefined,
    reference: { on: false, declined: false },
  });
  seen = data.view;
  return null;
}
const run = (cut: boolean): PlanView => {
  force.cut = cut;
  seen = null;
  void act(() => render(<Probe />, box));
  return seen as unknown as PlanView;
};

describe("the hook passes the cut of the comparison on to the view", () => {
  it("names the way and the sum without the choice when the comparison was not cut", () => {
    const view = run(false);
    expect(view.choice?.reasons[0]?.store).toBe("Far");
    expect(view.choice?.extra).toBeDefined();
  });
  it("names neither km nor euro when the comparison was cut", () => {
    const view = run(true);
    expect(view.choice?.reasons[0]?.store).toBe("Far");
    expect(view.choice?.extra).toBeUndefined();
  });
});
