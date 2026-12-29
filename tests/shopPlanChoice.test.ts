// Stores chosen by hand, made visible (#690): the reason a store is in the plan, what the choice adds (way and price), the way back to "Automatic" in one write, the sentence of a plan without
// any real price (no store has one, or only the plan's stores lack them), the sheet of an item without a price at the plan's store, and a choice for a store the planner may not use with its cause.
// The plans come from the real planner; positions and notes are self-written (tests/choiceFixture.ts).
import { afterEach, describe, expect, it } from "vitest";
import { editItemPin } from "../src/itemStorePins";
import { setLanguage } from "../src/i18n";
import { adviceText, planAdvice } from "../src/shopPlanAdvice";
import { extraText, itemsName, reasonText, withoutChoices } from "../src/shopPlanChoice";
import { planInput } from "../src/shopPlanItems";
import { applyStoresEdit } from "../src/storesEdit";
import { noPriceNote } from "../src/ui/buyAt";
import { HEAD, LIST, OWNER, PIN, PRICES, page, row } from "./choiceFixture";

afterEach(() => setLanguage("en"));

describe("the reason a store is in the plan", () => {
  it("names the store, the item and what it adds when the chosen store alone brings it in", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], [["Knoblauch", "Far"]]);
    expect(view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name)).toContain("Far");
    expect(view.choice?.reasons).toEqual([{ store: "Far", items: [{ item: 2, name: "Knoblauch" }] }]);
    expect(view.choice?.extra?.way?.km).toBeGreaterThan(10);
    expect(reasonText((view.choice?.reasons ?? [])[0])).toBe(
      "Far is in the plan because you want to buy Knoblauch there.",
    );
    expect(extraText(view.choice?.extra ?? {}, false)).toMatch(
      /^That makes the way about \d+(\.\d)? km and \d+–\d+ min longer( and the shopping about €\d+\.\d\d dearer)?\.$/,
    );
  });
  it("says in German what the choices change: the way and the number on top without them", () => {
    setLanguage("de");
    const plain = (t: string) => t.replace(/\u00a0/g, " ");
    expect(plain(extraText({ way: { km: 2.4, min: 3, max: 5 }, without: 11.67 }, false))).toBe(
      "Das macht den Weg ca. 2,4 km und 3–5 Min. länger. Ohne diese Ladenwahl läge die Summe oben bei ca. 11,67 €.",
    );
    expect(plain(extraText({ without: 11.67 }, true))).toBe(
      "Ohne diese Ladenwahlen läge die Summe oben bei ca. 11,67 €.",
    );
  });
  it("names the number on top without the choices: the displayed total of the plan without them, not a second sum", () => {
    const rows = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1)];
    const settings = { perStoreCost: 100, perKm: 0.3 };
    const withChoice = page(rows, [["Knoblauch", "Far"]], { settings });
    const free = page(rows, [], { settings });
    expect(withChoice.view.shown).not.toBeCloseTo(free.view.shown, 2);
    expect(withChoice.view.choice?.extra?.without).toBe(free.view.shown);
  });
  it("names the number for one store with several items: it equals the total after removing exactly those choices", () => {
    const rows = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1)];
    const settings = { perStoreCost: 100, perKm: 0.3 };
    const two = page(
      rows,
      [
        ["Knoblauch", "Far"],
        ["Brot", "Far"],
      ],
      { settings },
    );
    expect(two.view.choice?.reasons).toHaveLength(1);
    expect(two.view.choice?.extra?.without).toBe(page(rows, [], { settings }).view.shown);
  });
  it("names no number when other choices exist: the button removes only one store's choices, the comparison would remove all", () => {
    const rows = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1)];
    const settings = { perStoreCost: 100, perKm: 0.3 };
    const mixed = page(
      rows,
      [
        ["Knoblauch", "Far"],
        ["Milch", "Near"],
      ],
      { settings },
    );
    expect(mixed.view.choice?.reasons.map((r) => r.store)).toEqual(["Far"]);
    expect(mixed.view.choice?.extra?.way).toBeDefined();
    expect(mixed.view.choice?.extra?.without).toBeUndefined();
  });
  it("leaves out the number when the two totals do not differ by 5 cents", () => {
    const rows = [...PRICES, row("Near", "Knoblauch", 0.5)];
    const { view } = page(rows, [["Knoblauch", "Far"]]);
    expect(view.choice?.extra?.without).toBeUndefined();
  });
  it("names neither km nor euro when the comparison run was cut (its stop choice capped or not every combination checked)", () => {
    const rows = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1)];
    const settings = { perStoreCost: 100, perKm: 0.3 };
    expect(page(rows, [["Knoblauch", "Far"]], { settings }).view.choice?.extra).toBeDefined();
    const cut = page(rows, [["Knoblauch", "Far"]], { settings, cut: true });
    expect(cut.view.choice?.reasons[0]?.store).toBe("Far");
    expect(cut.view.choice?.extra).toBeUndefined();
  });
  it("lists every item in the reason line and names at most three on the button", () => {
    const names = ["Knoblauch", "Brot", "Milch", "Mehl", "Zimt"];
    const items = names.map((name, item) => ({ item, name }));
    expect(reasonText({ store: "Far", items })).toBe(
      "Far is in the plan because you want to buy Knoblauch, Brot, Milch, Mehl and Zimt there.",
    );
    expect(itemsName(items.slice(0, 3))).toBe("Knoblauch, Brot and Milch");
    expect(itemsName(items)).toBe("Knoblauch, Brot and 3 more");
  });
  it("says it in German, naming the items", () => {
    setLanguage("de");
    const items = [
      { item: 0, name: "Knoblauch" },
      { item: 1, name: "Brot" },
      { item: 2, name: "Milch" },
    ];
    expect(reasonText({ store: "Penny", items })).toBe(
      "Penny ist dabei, weil du Knoblauch, Brot und Milch dort kaufen willst.",
    );
  });
  it("gives no reason when the plan would visit the chosen store anyway", () => {
    expect(page([...PRICES, row("Near", "Knoblauch", 0.5)], [["Knoblauch", "Near"]]).view.choice).toBeUndefined();
  });
  it("gives nothing without a choice by hand", () => {
    expect(page(PRICES).view.choice).toBeUndefined();
  });
  it("leaves out the extra way when a store has no position", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], [["Knoblauch", "Far"]]);
    expect(view.choice?.reasons[0]?.store).toBe("Far");
    const text = [...HEAD, ...PRICES, row("Near", "Knoblauch", 0.5), ...PIN(["Knoblauch", "Far"])].join("\n") + "\n";
    const free = withoutChoices(planInput(LIST, text));
    expect(free?.items.some((it) => it.pin)).toBe(false);
  });
});

describe("a choice for a store the planner may not use", () => {
  it("is shown per store as not taking effect and does not change the plan", () => {
    const rows = [...PRICES, row("Near", "Knoblauch", 0.5)];
    const { view } = page(rows, [["Knoblauch", "Nowhere"]]);
    expect(view.choice?.reasons).toEqual([]);
    expect(view.choice?.ineffective).toEqual([
      { store: "Nowhere", cause: "unknown", items: [{ item: 2, name: "Knoblauch" }] },
    ]);
    expect(view.stores.map((s) => s.name)).toEqual(page(rows).view.stores.map((s) => s.name));
    expect(view.pins).toEqual({});
  });
  it("groups the items of one chain, with a built chain that has no store in the note as 'noStore'", () => {
    const { view } = page(PRICES, [
      ["Knoblauch", "Penny"],
      ["Brot", "Penny"],
    ]);
    const [d] = view.choice?.ineffective ?? [];
    expect(d.store).toBe("Penny");
    expect(d.cause).toBe("noStore");
    expect(d.items.map((i) => i.name)).toEqual(["Brot", "Knoblauch"]);
  });
});

describe("the way back", () => {
  it("takes several choices back in one write: the rows are gone, the plan without them follows", () => {
    const rows = [...PRICES, row("Near", "Knoblauch", 0.5)];
    const text = [...HEAD, ...rows, ...PIN(["Knoblauch", "Far"], ["Brot", "Far"])].join("\n") + "\n";
    const pins = [
      { item: "Knoblauch", store: "Far" },
      { item: "Brot", store: "Far" },
    ];
    const back = editItemPin(text, { kind: "removeMany", pins }, "en").text;
    expect(back).not.toContain("buy here");
    expect(planInput(LIST, back).items.some((it) => it.pin)).toBe(false);
    const viaNote = applyStoresEdit(text, { kind: "pin", edit: { kind: "removeMany", pins } }, "en");
    expect(viaNote).toBe(back);
  });
  it("takes a choice back only while it still names the store the page saw", () => {
    const text = [...HEAD, ...PRICES, ...PIN(["Knoblauch", "Far"])].join("\n") + "\n";
    const kept = editItemPin(text, { kind: "removeMany", pins: [{ item: "Knoblauch", store: "Near" }] }, "en").text;
    expect(kept).toContain("buy here");
  });
});

describe("a plan without any real price", () => {
  const rows = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 0.5)];
  it("says that no store has a price when no store has one, not 'enough' or 'save'", () => {
    const { view } = page(rows);
    const none = planAdvice({ ...view, storePrices: {} }, "atMost", { known: 0, open: 3 });
    expect(none).toMatchObject({ kind: "noprices" });
    expect(adviceText(none as never)).toBe("The plan knows no prices for your list yet and only estimates.");
    setLanguage("de");
    expect(adviceText(none as never)).toBe("Zu deiner Liste kennt der Plan noch keine Preise und schätzt nur.");
  });
  it("names the plan's stores when other stores have prices (the owner's case), with the reason line under it", () => {
    const { view, totals } = OWNER();
    expect(totals.known).toBe(0);
    const advice = planAdvice(view, "atMost", totals);
    expect(adviceText(advice as never)).toBe("No prices at Far, the plan estimates there.");
    expect(view.choice?.reasons[0]?.store).toBe("Far");
    setLanguage("de");
    expect(adviceText(advice as never)).toBe("Bei Far keine Preise, der Plan schätzt dort.");
  });
  it("keeps saying so with two or more chosen stores: the neutral sentence about them does not hide it", () => {
    const { view, totals } = OWNER();
    const far = view.stores[0];
    const both = {
      ...view,
      variants: [],
      pins: { 1: "Far", 2: "Near" },
      stores: [far, { ...far, name: "Near" }],
      choice: {
        reasons: [
          { store: "Far", items: [{ item: 1, name: "Brot" }] },
          { store: "Near", items: [{ item: 2, name: "Knoblauch" }] },
        ],
        ineffective: [],
      },
    };
    expect(adviceText(planAdvice(both, "atMost", totals) as never)).toBe(
      "You chose stores for single items. No prices at Far and Near, the plan estimates there.",
    );
  });
  it("keeps the normal sentence when some item has a price", () => {
    const { view } = page(rows);
    expect(planAdvice(view, "atMost", { known: 3, open: 3 })?.kind).not.toBe("noprices");
  });
  it("does not name a store twice: the sentence about too many chosen stores counts them, the reason lines name them", () => {
    const { view } = page(
      [...PRICES, row("Near", "Knoblauch", 0.5)],
      [
        ["Knoblauch", "Far"],
        ["Milch", "Near"],
      ],
      {
        settings: { maxStores: 1 },
      },
    );
    const a = planAdvice(view, "atMost");
    expect(a).toMatchObject({ kind: "pinned", n: 2, over: 1 });
    expect(adviceText(a as never)).toBe(
      "You chose items at 2 stores, more than your maximum of 1. The plan adds no other store.",
    );
    expect(view.choice?.reasons.map((r) => r.store)).toEqual(["Far"]);
  });
});

describe("the sheet of an item without a price at the plan's store", () => {
  it("names the store and the cheapest other store; no reason in the sheet of the chosen item itself", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], [["Knoblauch", "Far"]]);
    expect(noPriceNote(view, 2)).toBe("No price at Far. Counted with: price at Near, approx. €0.50.");
  });
  it("adds why the store is in the plan for another item, and no 'no price is known' beside 'No price at …'", () => {
    const { view } = page(
      [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1)],
      [["Knoblauch", "Far"]],
      { list: `${LIST}- [ ] Zimt\n`, settings: { perStoreCost: 100 } },
    );
    const note = noPriceNote(view, 3);
    expect(note).toBe("No price at Far. Far is in the plan because you want to buy Knoblauch there.");
    expect(note).not.toContain("known");
  });
  it("says that no price is known only for an item without a store of the plan", () => {
    const { view } = page(PRICES);
    expect(noPriceNote(view, 2)).toBe("No price at Near.");
    expect(noPriceNote({ ...view, stores: [], pins: {} }, 2)).toBe("No price is known for this item.");
    expect(noPriceNote({ ...view, stores: [], pins: {} }, 0)).toBe(
      "No store in the plan has a price for it. Near would have €1.00.",
    );
  });
});
