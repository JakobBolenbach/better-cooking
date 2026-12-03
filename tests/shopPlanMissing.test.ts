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

const ALDI = STORES + "| Aldi Nord | Aldi | | | | yes |\n";
const ALDI_ROWS = [reg("Vollmilch", 1.2, "1 l"), reg("Zimtstollen", 2, "500 g")];

describe("the reason a line has no price", () => {
  const keyOf = (name: string) => wantedOf(planInput(LIST, STORES).items.filter((i) => i.name === name))[0].key;

  it("is none when no chain note was read at all", () => {
    const { view } = plan({});
    expect(whyOf(view, "Thymian")).toEqual({ kind: "none" });
  });

  it("names the chains that fetch offers only (they never look for an item, so nothing is promised)", () => {
    const { view } = plan({
      penny: note("penny", "Penny", PENNY),
      kaufland: note("kaufland", "Kaufland", [reg("Vollmilch", 1.2, "1 l")]),
    });
    expect(whyOf(view, "Thymian")).toEqual({ kind: "offersOnly", stores: ["Penny", "Kaufland"] });
  });

  it("is noMatch with the nearest product at an offers-only chain", () => {
    const { view } = plan({ penny: note("penny", "Penny", PENNY) });
    expect(whyOf(view, "Zimt")).toEqual({ kind: "noMatch", near: { store: "Penny", title: "Zimtstollen" } });
  });

  it("is notAsked when a chain that looks for items has no miss for it (a new line, or cut by the budget)", () => {
    const { view } = plan(
      { penny: note("penny", "Penny", PENNY), "aldi-nord": note("aldi-nord", "Aldi Nord", ALDI_ROWS) },
      undefined,
      LIST,
      ALDI,
    );
    expect(whyOf(view, "Thymian")).toEqual({ kind: "notAsked" });
  });

  it("is notAsked, not noMatch, at a chain that looks for items: a title near the word is no reason without a miss", () => {
    const { view } = plan({ "aldi-nord": note("aldi-nord", "Aldi Nord", ALDI_ROWS) }, undefined, LIST, ALDI);
    expect(whyOf(view, "Zimt")).toEqual({ kind: "notAsked" });
  });

  it("is noSource, naming only the chains whose note carries the item as a miss", () => {
    const { view } = plan(
      {
        penny: note("penny", "Penny", PENNY),
        "aldi-nord": note("aldi-nord", "Aldi Nord", ALDI_ROWS, [keyOf("Thymian")]),
      },
      undefined,
      LIST,
      ALDI,
    );
    expect(whyOf(view, "Thymian")).toEqual({ kind: "noSource", searched: ["Aldi Nord"] });
  });

  it("is noMatch when the same note looked for the item (a miss) and has a product near it: looked at and refused", () => {
    const { view } = plan(
      { "aldi-nord": note("aldi-nord", "Aldi Nord", ALDI_ROWS, [keyOf("Zimt")]) },
      undefined,
      LIST,
      ALDI,
    );
    expect(whyOf(view, "Zimt")).toEqual({ kind: "noMatch", near: { store: "Aldi Nord", title: "Zimtstollen" } });
  });

  it("does not know yet that eggs are near egg whites (the mapping of parts to Eier is a later change): a miss gives noSource", () => {
    const { view } = plan(
      { "aldi-nord": note("aldi-nord", "Aldi Nord", [reg("Freilandeier", 3, "10 Stück")], [keyOf("Eiweiß")]) },
      undefined,
      LIST,
      ALDI,
    );
    expect(whyOf(view, "Eiweiß")).toEqual({ kind: "noSource", searched: ["Aldi Nord"] });
  });

  it("looks at the reference chain's note when the setting and the box are on, and says nothing of asking when they are not", () => {
    const c = { "aldi-nord": note("aldi-nord", "Aldi Nord", ALDI_ROWS, [keyOf("Thymian")]) };
    expect(whyOf(plan(c).view, "Thymian")).toEqual({ kind: "noSource", searched: ["Aldi Nord"] });
    const fresh = { "aldi-nord": note("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.2, "1 l")]) };
    expect(whyOf(plan(fresh, { on: true, ticked: true }).view, "Thymian")).toEqual({ kind: "notAsked" });
    expect(whyOf(plan(fresh, { on: false, ticked: false }).view, "Thymian")).toEqual({ kind: "none" });
    expect(whyOf(plan(fresh, { on: true, ticked: false }).view, "Thymian")).toEqual({ kind: "none" });
  });

  it("finds no near product in the middle of a word (Reis is no part of Preiselbeeren)", () => {
    const { view } = plan(
      { penny: note("penny", "Penny", [reg("Preiselbeeren", 2, "200 g")]) },
      undefined,
      "- [ ] 200 g Reis\n",
    );
    expect(whyOf(view, "Reis")).toEqual({ kind: "offersOnly", stores: ["Penny"] });
  });

  it("does not offer a product the user rejected for the item", () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Zimt | Penny | Zimtstollen | no |\n";
    const { view } = plan({ penny: note("penny", "Penny", PENNY) }, undefined, LIST, STORES + choices);
    expect(whyOf(view, "Zimt")).toEqual({ kind: "offersOnly", stores: ["Penny"] });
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
  it("is unreadable when the note exists but cannot be read", () => {
    expect(referenceState(true, true, false, true)).toBe("unreadable");
    expect(referenceState(true, false, false, true)).toBe("unticked");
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
  it("says the note cannot be read when a damaged reference note is there, instead of promising a fetch", () => {
    const c = { ...catalogs, "aldi-nord": "this is not a prices note" };
    const { input, view } = plan(c, { on: true, ticked: true });
    expect(input.referenceUnreadable).toBe(true);
    expect(view.referenceHint).toBe("unreadable");
    expect(plan(catalogs, { on: true, ticked: true }).input.referenceUnreadable).toBe(false);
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
