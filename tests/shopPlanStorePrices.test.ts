// The price per store in the price sheet (#673) is an estimate exactly where the plan's own line is one ("ca."): a price per bunch for a weight, a weight turned into pieces, a plain price.
import { describe, expect, it } from "vitest";
import { plan, row } from "./shopUnitsPlanHelper";
import { isEstimate } from "../src/shoppingByStore";

describe("storePrices agree with the line of the plan", () => {
  it.each([
    ["a weight against a price per bunch", "- [ ] 80 g Petersilie\n", row("Petersilie", "1 Bund", "0.99")],
    ["pieces against a price per kilo", "- [ ] 2 Zwiebeln\n", row("Zwiebeln", "1 kg", "1.50")],
    ["a plain price", "- [ ] 1 kg Mehl\n", row("Mehl", "1 kg", "1.19")],
  ])("%s", (_name, list, price) => {
    const { view } = plan(list, price);
    const line = view?.stores[0].lines[0];
    const shown = view?.storePrices[0].Lidl;
    expect(line).toBeDefined();
    expect(shown?.price).toBe(line?.price);
    expect(!!shown?.estimate).toBe(isEstimate(line as never));
  });
  it("has no entry for a store without a usable price", () => {
    const { view } = plan("- [ ] 1 kg Mehl\n", row("Mehl", "1 kg", "1.19"));
    expect(Object.keys(view?.storePrices[0] ?? {})).toEqual(["Lidl"]);
  });
});
