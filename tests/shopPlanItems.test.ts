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
    expect(shopSettingsOf({ ...DEFAULTS, shopMaxStores: -2, shopKmCost: -1 })).toMatchObject({
      maxStores: 3,
      perKm: 0.3,
    });
  });
});

describe("planInput and runPlan", () => {
  it("plans the open items from the two notes", () => {
    const input = planInput(LIST, STORES);
    const r = runPlan(input, {
      today: "2026-12-01",
      mode: "atMost",
      settings: { perStoreCost: 0, perKm: 0, minSaving: 0 },
    });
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
    expect(max.type === "text" && max.get({ ...DEFAULTS, shopMaxStores: -2 })).toBe("3");
  });

  it("saves a valid value and refuses an invalid one with a hint", async () => {
    const st = fakeStore();
    const spec = (id: string) => SHOP_SPECS.find((s) => s.id === id)!;
    expect(await commitSetting(spec("shopMaxStores"), st, "2")).toEqual({ saved: true });
    expect(st.settings().shopMaxStores).toBe(2);
    // no upper bound: 9 and 25 are saved as typed
    for (const n of ["9", "25"]) expect(await commitSetting(spec("shopMaxStores"), st, n)).toEqual({ saved: true });
    expect(st.settings().shopMaxStores).toBe(25);
    await commitSetting(spec("shopMaxStores"), st, "2");
    for (const bad of ["0", "2,5", "x"]) {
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
    // a sprig and a spoon of the herb are one need: at least one pack
    expect(names("- [ ] 2 Zweige Thymian\n- [ ] 1 TL Thymian\n")).toEqual(["Thymian||"]);
    // a firm amount is bought anyway and covers the herb units
    expect(names("- [ ] 2 Zweige Thymian\n- [ ] 20 g Thymian\n")).toEqual(["Thymian|20|g"]);
  });

  it("counts bunches and pots as packs and keeps sheets as a count", () => {
    expect(names("- [ ] 3 Bund Frühlingszwiebeln\n- [ ] 1 Bund Frühlingszwiebeln\n")).toEqual([
      "Frühlingszwiebeln|4|Bund",
    ]);
    expect(names("- [ ] 2 Bund Petersilie\n- [ ] 2 Zweige Petersilie\n")).toEqual(["Petersilie|2|Bund"]);
    // spoons of a herb that is bought by the bunch or the pot give way to the bunch, a sheet to the pot
    expect(names("- [ ] 1 Bund Petersilie\n- [ ] 2 EL Petersilie, gehackt\n")).toEqual(["Petersilie|1|Bund"]);
    expect(names("- [ ] 1 Topf Basilikum\n- [ ] 6 Blätter Basilikum\n")).toEqual(["Basilikum|1|Topf"]);
    expect(names("- [ ] 6 Blatt Basilikum\n- [ ] 2 EL Basilikum\n")).toEqual(["Basilikum|6|Blatt"]);
    expect(names("- [ ] 1 Topf Basilikum\n")).toEqual(["Basilikum|1|Topf"]);
    expect(names("- [ ] 12 Blatt Gelatine\n")).toEqual(["Gelatine|12|Blatt"]);
  });

  it("never drops a row with an amount in a unit that has no size for the ingredient", () => {
    expect(names("- [ ] 2 Päckchen Puddingpulver\n- [ ] 1 TL Puddingpulver\n")).toEqual([
      "Puddingpulver|2|Päckchen",
      "Puddingpulver|5|ml",
    ]);
    expect(names("- [ ] 1 Päckchen Vanillezucker\n- [ ] 5 g Vanillezucker\n")).toEqual(["Vanillezucker|13|g"]);
    expect(names("- [ ] 1 Päckchen Puddingpulver\n")).toEqual(["Puddingpulver|1|Päckchen"]);
  });

  it("adds every row that can be converted to one need, pieces with a typical size too", () => {
    const one = (list: string) => shopItemsFromList(list).map((i) => `${i.amount}${i.unit ?? ""}`);
    expect(one("- [ ] 2 Päckchen Backpulver\n- [ ] 1 TL Backpulver\n")).toEqual(["35g"]);
    expect(one("- [ ] 1 Würfel Hefe\n- [ ] 10 g Hefe\n")).toEqual(["52g"]);
    expect(one("- [ ] 2 sticks butter\n- [ ] 100 g butter\n")).toEqual(["326g"]);
    expect(one("- [ ] 1 Becher Sahne\n- [ ] 100 ml Sahne\n")).toEqual(["300ml"]);
    expect(one("- [ ] 1 Becher Joghurt\n- [ ] 100 g Joghurt\n")).toEqual(["250g"]);
    expect(one("- [ ] 4 Scheiben Speck\n- [ ] 200 g Speck\n")).toEqual(["280g"]);
    expect(one("- [ ] 1 Würfel Hefe\n- [ ] 1 TL Hefe\n")).toEqual(["47g"]);
  });

  it("marks a packet of yeast as the dry bag and keeps it apart from the fresh cube", () => {
    const out = shopItemsFromList("- [ ] 1 Päckchen Hefe\n- [ ] 1 Würfel Hefe\n- [ ] 1 Päckchen frische Hefe\n");
    expect(out.filter((i) => i.packet).map((i) => `${i.amount}${i.unit}|${i.packet}`)).toEqual(["7g|Päckchen"]);
    expect(out.filter((i) => !i.packet).map((i) => i.name)).toEqual(["Hefe", "frische Hefe"]);
  });

  it("keeps a unit without a size for the ingredient as a need of its own, never dropped", () => {
    expect(names("- [ ] 2 Scheiben Zitrone\n- [ ] 50 g Zitrone\n")).toEqual(["Zitrone|2|Scheiben", "Zitrone|50|g"]);
  });

  it("lets a unit of a herb without a size give way to any row with an amount", () => {
    expect(names("- [ ] 2 Zweige Thymian\n- [ ] 20 g Thymian\n")).toEqual(["Thymian|20|g"]);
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
    expect(names("- [ ] 1 Dose Tomaten (400 g)\n- [ ] 2 Tomaten\n").sort()).toEqual(["Tomaten|2|", "Tomaten|400|g"]);
  });

  it("reads the size of a container: 2 cans of 400 g are 800 g, a can without a size is a count", () => {
    expect(names("- [ ] 2 Dosen Tomaten (400 g)\n")).toEqual(["Tomaten|800|g"]);
    expect(names("- [ ] 2 Dosen (à 400 g) Tomaten\n")).toEqual(["Tomaten|800|g"]);
    expect(names("- [ ] 2 Dosen Tomaten\n")).toEqual(["Tomaten|2|"]);
  });
});
