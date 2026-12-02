// Shared helpers of the unit plan tests (#238): a store note, price rows and the plan of one list. Self-written notes and prices.
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";

export const HEAD = `# Stores

## Lidl
- Distance: 2 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
`;
export const rows = (...r: string[]) => r.map((x) => `| Lidl | ${x} |`).join("\n");
export const plan = (list: string, ...prices: string[]) => {
  const input = planInput(list, HEAD + rows(...prices));
  const req = { today: "2026-12-01", mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0 } };
  const result = runPlan(input, req);
  return { result, view: planView(result, input, req), line: result.best?.stores[0]?.items[0] };
};
