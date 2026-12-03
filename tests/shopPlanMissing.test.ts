// Why a line of the shopping plan has no price (#342, ADR 0012): no source, not recognised (with the nearest product), and the hint about reference
// prices. Self-written notes and lists.
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { wantedOf } from "../src/fetchPlan";
import { referenceHint, referenceState } from "../src/shopPlanMissing";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";

const TODAY = "2026-12-02";
const reg = (product: string, price: number, amount: string): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: product,
  page: "",
});
const note = (chain: string, name: string, regular: PriceCatalog["regular"], misses: string[] = []): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        fetched: "2026-12-01T10:00",
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: misses.map((key) => ({ key, day: "2026-12-01" })),
      },
      offers: [],
      regular,
    },
    name,
    "en",
  );
const STORES = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Penny | Penny | | | | yes |
| Kaufland | Kaufland | | | | yes |
`;
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 Zweig Thymian\n- [ ] 2 TL Zimt\n- [ ] 4 Eiweiß\n";
const PENNY = [reg("Vollmilch", 1.1, "1 l"), reg("Zimtstollen", 2.49, "500 g")];
const REQ = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0 } };

const plan = (
  catalogs: Record<string, string>,
  reference?: { on: boolean; ticked: boolean },
  list = LIST,
  stores = STORES,
) => {
  const input = planInput(list, stores, { catalogs, today: TODAY });
  const view = planView(runPlan(input, REQ), input, { ...REQ, ...(reference ? { reference } : {}) });
  return { input, view: view! };
};
const whyOf = (v: ReturnType<typeof plan>["view"], name: string) => v.missing.find((m) => m.name === name)?.why;

describe("the reason a line has no price", () => {
  it("is none when no chain note was read at all", () => {
    const { view } = plan({});
    expect(whyOf(view, "Thymian")).toEqual({ kind: "none" });
  });

  it("is noMatch with the nearest product when a title holds the word but the matching refuses it", () => {
    const { view } = plan({ penny: note("penny", "Penny", PENNY) });
    expect(whyOf(view, "Zimt")).toEqual({ kind: "noMatch", near: { store: "Penny", title: "Zimtstollen" } });
  });

  const keyOf = (name: string) => wantedOf(planInput(LIST, STORES).items.filter((i) => i.name === name))[0].key;

  it("is notAsked, not noSource, when no note carries a miss for the item (a new line, or cut by the budget)", () => {
    const { view } = plan({
      penny: note("penny", "Penny", PENNY),
      kaufland: note("kaufland", "Kaufland", [reg("Vollmilch", 1.2, "1 l")]),
    });
    expect(whyOf(view, "Thymian")).toEqual({ kind: "notAsked" });
  });

  it("is noSource, naming only the chains whose note carries the item as a miss", () => {
    const { view } = plan({
      penny: note("penny", "Penny", PENNY, [keyOf("Thymian")]),
      kaufland: note("kaufland", "Kaufland", [reg("Vollmilch", 1.2, "1 l")]),
    });
    expect(whyOf(view, "Thymian")).toEqual({ kind: "noSource", searched: ["Penny"] });
  });

  it("prefers noSource over a near product when a chain recorded the miss", () => {
    const { view } = plan({ penny: note("penny", "Penny", PENNY, [keyOf("Zimt")]) });
    expect(whyOf(view, "Zimt")).toEqual({ kind: "noSource", searched: ["Penny"] });
  });

  it("looks at the reference chains' notes too", () => {
    const { view } = plan({
      "aldi-nord": note("aldi-nord", "Aldi Nord", [reg("Zimtstollen", 2, "500 g")], [keyOf("Thymian")]),
    });
    expect(whyOf(view, "Zimt")).toEqual({ kind: "noMatch", near: { store: "Aldi Nord", title: "Zimtstollen" } });
    expect(whyOf(view, "Thymian")).toEqual({ kind: "noSource", searched: ["Aldi Nord"] });
  });

  it("finds no near product in the middle of a word (Reis is no part of Preiselbeeren)", () => {
    const { view } = plan(
      { penny: note("penny", "Penny", [reg("Preiselbeeren", 2, "200 g")]) },
      undefined,
      "- [ ] 200 g Reis\n",
    );
    expect(whyOf(view, "Reis")).toEqual({ kind: "notAsked" });
  });

  it("does not offer a product the user rejected for the item", () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Zimt | Penny | Zimtstollen | no |\n";
    const { view } = plan({ penny: note("penny", "Penny", PENNY) }, undefined, LIST, STORES + choices);
    expect(whyOf(view, "Zimt")).toEqual({ kind: "notAsked" });
  });

  it("keeps the other reasons: an item that has a price row is not in the list of reasons", () => {
    const { view } = plan({ penny: note("penny", "Penny", PENNY) });
    expect(view.missing.map((m) => m.name)).not.toContain("Milch");
  });
});

describe("referenceState", () => {
  it.each([
    [false, false, false, "off"],
    [false, true, true, "off"],
    [true, false, false, "unticked"],
    [true, false, true, "unticked"],
    [true, true, false, "notFetched"],
    [true, true, true, "ready"],
  ] as const)("setting %s, box %s, note %s: %s", (on, ok, has, state) => {
    expect(referenceState(on, ok, has)).toBe(state);
  });
});

describe("the reference hint", () => {
  const catalogs = { penny: note("penny", "Penny", PENNY) };
  it("shows the state when items have no price and no reference source exists", () => {
    expect(plan(catalogs, { on: false, ticked: false }).view.referenceHint).toBe("off");
    expect(plan(catalogs, { on: true, ticked: false }).view.referenceHint).toBe("unticked");
    expect(plan(catalogs, { on: true, ticked: true }).view.referenceHint).toBe("notFetched");
  });
  it("is gone once the chain's note was fetched and still prices nothing of the missing items (ready)", () => {
    const c = { ...catalogs, "aldi-nord": note("aldi-nord", "Aldi Nord", [reg("Kokosöl", 3, "200 g")]) };
    const { input, view } = plan(c, { on: true, ticked: true });
    expect(input.reference).toEqual([]);
    expect(input.notes?.map((n) => n.id)).toContain("aldi-nord");
    expect(view.missing.length).toBeGreaterThan(0);
    expect(view.referenceHint).toBeUndefined();
    // With the box not ticked the same notes still say so: only the fetched note makes it ready.
    expect(plan(c, { on: true, ticked: false }).view.referenceHint).toBe("unticked");
  });
  it("depends on the missing items: gone when a reference price covers them, shown when one stays unpriced", () => {
    const c = { "aldi-nord": note("aldi-nord", "Aldi Nord", [reg("Thymian", 1.5, "1")]) };
    const only = plan(c, { on: false, ticked: false }, "- [ ] 1 Zweig Thymian\n");
    expect(only.input.reference?.length).toBeGreaterThan(0);
    expect(only.view.referenceHint).toBeUndefined();
    expect(plan(c, { on: false, ticked: false }).view.referenceHint).toBe("off");
  });
  it("is gone when Aldi Nord is a chain of the plan: its run asks for every item, the setting adds nothing", () => {
    const stores = STORES + "| Aldi Nord | Aldi | | | | yes |\n";
    const c = {
      penny: note("penny", "Penny", PENNY),
      "aldi-nord": note("aldi-nord", "Aldi Nord", [reg("Kokosöl", 3, "200 g")]),
    };
    const { input, view } = plan(c, { on: false, ticked: false }, LIST, stores);
    expect(input.chainIds).toContain("aldi-nord");
    expect(view.missing.length).toBeGreaterThan(0);
    expect(view.referenceHint).toBeUndefined();
    expect(plan(c, { on: true, ticked: false }, LIST, stores).view.referenceHint).toBeUndefined();
  });
  it("is gone when nothing is missing", () => {
    const { view } = plan(catalogs, { on: false, ticked: false }, "- [ ] 1 l Milch\n");
    expect(view.missing).toEqual([]);
    expect(view.referenceHint).toBeUndefined();
  });
  it("is gone when the plan does not know the flags", () => {
    expect(plan(catalogs).view.referenceHint).toBeUndefined();
  });
  it("is a pure function of flags, input and missing items", () => {
    const { input, view } = plan(catalogs);
    expect(referenceHint({ on: false, ticked: false }, input, view.missing)).toBe("off");
    expect(referenceHint({ on: false, ticked: false }, input, [])).toBeUndefined();
  });
});
