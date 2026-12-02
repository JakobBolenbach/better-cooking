// The glue between the notes and the shopping planner (#238): open items with amounts, the settings, and a plan from two note texts.
// Self-written notes.
import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../src/settings";
import { planInput, runPlan, shopItemsFromList, shopSettingsOf } from "../src/shopPlanItems";
import { readWhole, SHOP_SPECS } from "../src/settingsSpecsShop";
import { commitSetting } from "../src/settingsSpec";
import { fakeStore } from "./settingsStoreFake";

const LIST = `# Shopping list

- [ ] 500 g Spaghetti · Pasta
- [x] 1 Brot
- [ ] 1,5 l Milch
- [ ] Spülmittel

## Market

- [ ] 2 Zwiebeln

Some prose line - [ ] not an item
`;

const STORES = `# Stores

## Lidl
- Distance: 2 km

## Aldi
- Distance: 3 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch |  | 1.20 | 1 l |  |  | 2026-11-20 | manual |
| Aldi | Milch |  | 1.00 | 1 l |  |  | 2026-11-20 | manual |
| Lidl | Spaghetti |  | 0.80 | 500 g |  |  | 2026-11-20 | manual |
`;

describe("shopItemsFromList", () => {
  it("takes the open items with amount and unit, also under a store heading, and leaves out done lines and prose", () => {
    const items = shopItemsFromList(LIST);
    expect(items.map((i) => i.name)).toEqual(["Spaghetti", "Milch", "Spülmittel", "Zwiebeln"]);
    expect(items[0]).toMatchObject({ amount: 500, unit: "g" });
    expect(items[1]).toMatchObject({ amount: 1500, unit: "ml" });
    expect(items[2].amount).toBeUndefined();
  });

  it("uses the key the price book uses", () => {
    const [milk] = shopItemsFromList("- [ ] 1 l Milch\n");
    const { prices } = planInput("", STORES);
    expect(prices.some((p) => p.item === milk.key)).toBe(true);
  });

  it("gives nothing for an empty or missing note", () => {
    expect(shopItemsFromList("")).toEqual([]);
  });
});

describe("shopSettingsOf", () => {
  it("maps the settings and falls back to the defaults for a value that is not valid", () => {
    expect(shopSettingsOf({ ...DEFAULTS, shopMaxStores: 2, shopAppPrices: false })).toMatchObject({
      maxStores: 2,
      includeAppOnly: false,
    });
    expect(shopSettingsOf({ ...DEFAULTS, shopMaxStores: 99, shopKmCost: -1 })).toMatchObject({
      maxStores: 3,
      perKm: 0.3,
    });
  });
});

describe("planInput and runPlan", () => {
  it("plans the open items from the two notes", () => {
    const input = planInput(LIST, STORES);
    const r = runPlan(input, { today: "2026-12-01", mode: "atMost", settings: { perStoreCost: 0, perKm: 0 } });
    const lines = r.best!.stores.flatMap((s) => s.items.map((i) => `${s.name}:${i.name}`));
    expect(lines).toContain("Aldi:Milch");
    expect(lines).toContain("Lidl:Spaghetti");
    expect(r.best!.missing.map((m) => m.key)).toHaveLength(2);
  });
});

describe("the settings of the plan", () => {
  it("reads whole numbers as digits only and money like the price book", async () => {
    expect(readWhole(" 90 ")).toBe(90);
    for (const bad of ["", "abc", "-1", "1.000", "2,5"]) expect(readWhole(bad)).toBeUndefined();
    const st = fakeStore();
    const cost = SHOP_SPECS.find((s) => s.id === "shopStoreCost")!;
    for (const [typed, n] of [
      ["0,30", 0.3],
      ["2.5", 2.5],
      ["1,50 €", 1.5],
    ] as const) {
      await commitSetting(cost, st, typed);
      expect(st.settings().shopStoreCost, typed).toBe(n);
    }
    expect((await commitSetting(cost, st, "x")).saved).toBe(false);
  });

  it("shows the value the plan uses, also when data.json holds one that is not valid", () => {
    const max = SHOP_SPECS.find((s) => s.id === "shopMaxStores")!;
    expect(max.type === "text" && max.get({ ...DEFAULTS, shopMaxStores: 99 })).toBe("3");
  });

  it("saves a valid value and refuses an invalid one with a hint", async () => {
    const st = fakeStore();
    const spec = (id: string) => SHOP_SPECS.find((s) => s.id === id)!;
    expect(await commitSetting(spec("shopMaxStores"), st, "2")).toEqual({ saved: true });
    expect(st.settings().shopMaxStores).toBe(2);
    for (const bad of ["0", "9", "2,5", "x"]) {
      const r = await commitSetting(spec("shopMaxStores"), st, bad);
      expect(r.saved, bad).toBe(false);
      expect(r.hint).toBeTruthy();
    }
    expect(st.settings().shopMaxStores).toBe(2);
    const km = spec("shopKmCost");
    expect(km.more).toBe(true);
    expect(await commitSetting(km, st, "0,5")).toEqual({ saved: true });
    expect(st.settings().shopKmCost).toBe(0.5);
    expect(spec("shopStoreCost").more).toBe(true);
    expect(spec("shopMaxStores").more).toBeUndefined();
  });
});

describe("one item per ingredient and kind of amount", () => {
  const names = (t: string) => shopItemsFromList(t).map((i) => `${i.name}|${i.amount ?? ""}|${i.unit ?? ""}`);

  it("adds amounts of one kind in g, ml or pieces", () => {
    expect(names("- [ ] 500 g Mehl\n- [ ] 1 kg Mehl\n")).toEqual(["Mehl|1500|g"]);
    expect(names("- [ ] 2 Zwiebeln\n- [ ] 3 Zwiebeln\n")).toEqual(["Zwiebeln|5|"]);
  });

  it("merges a row without amount into one with an amount", () => {
    expect(names("- [ ] Mehl\n- [ ] 500 g Mehl\n")).toEqual(["Mehl|500|g"]);
  });

  it("converts spoons, cups, pinches and imperial units into g or ml and never drops a row", () => {
    // 2 EL = 30 ml of sugar at 0.85 g/ml
    expect(names("- [ ] 2 EL Zucker\n- [ ] 200 g Zucker\n")).toEqual(["Zucker|225.5|g"]);
    expect(names("- [ ] 2 EL Zucker\n- [ ] 1 TL Zucker\n- [ ] 3 EL Zucker\n")).toEqual(["Zucker|80|ml"]);
    expect(names("- [ ] 1 Prise Salz\n- [ ] 2 Messerspitzen Salz\n")).toEqual(["Salz|1.5|g"]);
    expect(names("- [ ] 1 Tasse Wasser\n")).toEqual(["Wasser|200|ml"]);
    expect(names("- [ ] 1 cup Wasser\n")).toEqual(["Wasser|240|ml"]);
    expect(names("- [ ] 8 oz Quark\n- [ ] 1 lb Quark\n")).toEqual(["Quark|680.4|g"]);
  });

  it("adds a need in g and one in ml of one ingredient through the density, estimated", () => {
    expect(names("- [ ] 200 g Milch\n- [ ] 100 ml Milch\n")).toEqual(["Milch|300|g"]);
    const [oil] = shopItemsFromList("- [ ] 200 ml Olivenöl\n- [ ] 1 EL Olivenöl\n");
    expect(oil).toMatchObject({ unit: "ml", convertedPart: 15 });
    expect(oil.amount).toBeCloseTo(215);
  });

  it("marks what was converted as estimated and leaves exact amounts alone", () => {
    const [butter] = shopItemsFromList("- [ ] 2 EL Butter\n- [ ] 50 g Butter\n- [ ] 1 TL Butter\n");
    expect(butter.unit).toBe("g");
    expect(butter.amount).toBeCloseTo(50 + 30 * 0.95 + 5 * 0.95);
    expect(butter.convertedPart).toBeCloseTo(33.25);
    expect(shopItemsFromList("- [ ] 500 g Mehl\n")[0].convertedPart).toBeUndefined();
  });

  it("takes a sprig or a handful as no amount (at least one pack) and lets any amount cover it", () => {
    expect(names("- [ ] 2 Zweige Thymian\n- [ ] 1 Handvoll Thymian\n")).toEqual(["Thymian||"]);
    expect(names("- [ ] 2 Zweige Thymian\n- [ ] 1 TL Thymian\n")).toEqual(["Thymian|5|ml"]);
  });

  it("counts bunches and pots as packs and keeps sheets as a count", () => {
    expect(names("- [ ] 3 Bund Frühlingszwiebeln\n- [ ] 1 Bund Frühlingszwiebeln\n")).toEqual([
      "Frühlingszwiebeln|4|Bund",
    ]);
    expect(names("- [ ] 2 Bund Petersilie\n- [ ] 2 Zweige Petersilie\n")).toEqual(["Petersilie|2|Bund"]);
    expect(names("- [ ] 1 Topf Basilikum\n")).toEqual(["Basilikum|1|Topf"]);
    expect(names("- [ ] 12 Blatt Gelatine\n")).toEqual(["Gelatine|12|Blatt"]);
  });

  it("never drops a row with an amount in a unit that cannot be converted", () => {
    expect(names("- [ ] 2 Päckchen Backpulver\n- [ ] 1 TL Backpulver\n")).toEqual([
      "Backpulver|2|Päckchen",
      "Backpulver|5|ml",
    ]);
    expect(names("- [ ] 1 stick butter\n- [ ] 100 g butter\n")).toEqual(["butter|1|stick", "butter|100|g"]);
    expect(names("- [ ] 1 Päckchen Vanillezucker\n- [ ] 5 g Vanillezucker\n")).toEqual([
      "Vanillezucker|1|Päckchen",
      "Vanillezucker|5|g",
    ]);
    expect(names("- [ ] 1 Päckchen Vanillezucker\n")).toEqual(["Vanillezucker|1|Päckchen"]);
  });

  it("reads the units of herbs and fl oz from a list line", () => {
    expect(names("- [ ] 2 Stiele Dill\n- [ ] 1 Stängel Dill\n")).toEqual(["Dill||"]);
    expect(names("- [ ] 2 stalks celery\n- [ ] 1 stalk celery\n")).toEqual(["celery||"]);
    expect(names("- [ ] 2 fl oz milk\n")).toEqual(["milk|59.14|ml"]);
    expect(names("- [ ] 1 Topf Basilikum\n- [ ] 2 Töpfe Basilikum\n")).toEqual(["Basilikum|3|Topf"]);
  });

  it("keeps the amount undefined for two rows without amount", () => {
    expect(names("- [ ] Mehl\n- [ ] Mehl\n")).toEqual(["Mehl||"]);
  });

  it("marks a need from a container as pack-only", () => {
    const [cans, fresh, ...more] = shopItemsFromList("- [ ] 2 Dosen Tomaten (400 g)\n- [ ] 200 g Tomaten\n");
    // Tinned and fresh goods of one key are two items: loose goods never join the packs, and the container is kept for the matching.
    expect(cans).toMatchObject({ amount: 800, unit: "g", packOnly: true, container: "Dosen" });
    expect(fresh).toMatchObject({ amount: 200, unit: "g" });
    expect(fresh.packOnly).toBeUndefined();
    expect(more).toEqual([]);
    expect(shopItemsFromList("- [ ] 200 g Tomaten\n")[0].packOnly).toBeUndefined();
  });

  it("keeps a row without amount of fresh goods next to a can of the same name (never dropped)", () => {
    expect(names("- [ ] Tomaten\n- [ ] 2 Dosen Tomaten\n")).toEqual(["Tomaten||", "Tomaten|2|"]);
  });

  it("marks the less firm needs of one ingredient as supplements", () => {
    const flag = (list: string) => shopItemsFromList(list).map((i) => `${i.amount}${i.unit ?? ""}:${!!i.supplement}`);
    expect(flag("- [ ] 2 Päckchen Backpulver\n- [ ] 1 TL Backpulver\n")).toEqual(["2Päckchen:false", "5ml:true"]);
    expect(flag("- [ ] 1 Würfel Hefe\n- [ ] 10 g Hefe\n")).toEqual(["1Würfel:true", "10g:false"]);
    expect(flag("- [ ] 300 g Eier\n- [ ] 2 Eier\n")).toEqual(["300g:false", "2:false"]);
  });

  it("keeps different kinds apart when pieces have no weight", () => {
    expect(names("- [ ] 300 g Eier\n- [ ] 2 Eier\n")).toEqual(["Eier|300|g", "Eier|2|"]);
  });

  it("adds pieces with a piece weight to the weight of the same ingredient, marked as estimated", () => {
    const [it] = shopItemsFromList("- [ ] 300 g Zwiebeln\n- [ ] 2 Zwiebeln\n");
    expect(shopItemsFromList("- [ ] 300 g Zwiebeln\n- [ ] 2 Zwiebeln\n")).toHaveLength(1);
    expect(it).toMatchObject({ amount: 500, unit: "g", estimatedPart: 200 });
    expect(shopItemsFromList("- [ ] 300 g Zwiebeln\n")[0].estimatedPart).toBeUndefined();
  });

  it("keeps the pieces of a fresh item apart from a can of it", () => {
    expect(names("- [ ] 1 Dose Tomaten (400 g)\n- [ ] 2 Tomaten\n")).toEqual(["Tomaten|400|g", "Tomaten|2|"]);
  });

  it("reads the size of a container: 2 cans of 400 g are 800 g, a can without a size is a count", () => {
    expect(names("- [ ] 2 Dosen Tomaten (400 g)\n")).toEqual(["Tomaten|800|g"]);
    expect(names("- [ ] 2 Dosen (à 400 g) Tomaten\n")).toEqual(["Tomaten|800|g"]);
    expect(names("- [ ] 2 Dosen Tomaten\n")).toEqual(["Tomaten|2|"]);
  });
});
