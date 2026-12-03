import { describe, expect, it } from "vitest";
import { boughtAs, eggsNeeded } from "../src/buyAs";
import { shopItemsFromList } from "../src/shopPlanItems";

const as = (name: string, amount?: number, unit?: string) => boughtAs({ name, amount, unit });

describe("buy a part as the whole", () => {
  it("egg yolk and white are eggs, 1 per piece", () => {
    for (const n of ["Eigelb", "Eidotter", "Eiweiß", "Eiweiss", "Eiklar", "eiweisse", "Eigelbe"])
      expect(as(n, 3), n).toMatchObject({ name: "Eier", amount: 3 });
    expect(as("Eigelb")).toMatchObject({ name: "Eier", amount: 1, part: "yolk" });
    expect(as("Eiweiß")).toMatchObject({ part: "white" });
    expect(as("Eiweiß, von einem Ei", 1)).toMatchObject({ name: "Eier", amount: 1 });
    expect(as("Eigelb (Größe M)", 2)).toMatchObject({ amount: 2 });
    expect(as("Eigelb", 2, "Stück")).toMatchObject({ amount: 2 });
  });

  it("juice, zest and peel of a fruit are the fruit in pieces", () => {
    expect(as("Saft einer Zitrone")).toEqual({ name: "Zitrone", amount: 1 });
    expect(as("Saft von 2 Zitronen")).toEqual({ name: "Zitronen", amount: 2 });
    expect(as("Abrieb von 1 Bio-Zitrone")).toEqual({ name: "Zitrone", amount: 1 });
    expect(as("Abrieb von 1 unbehandelten Zitrone")).toEqual({ name: "Zitrone", amount: 1 });
    expect(as("Saft von 1/2 Limette")).toEqual({ name: "Limette", amount: 0.5 });
    expect(as("Schale einer Orange")).toEqual({ name: "Orange", amount: 1 });
    expect(as("abgeriebene Schale von 2 Orangen")).toEqual({ name: "Orangen", amount: 2 });
    expect(as("Saft und Abrieb einer Zitrone")).toEqual({ name: "Zitrone", amount: 1 });
    expect(as("Zitronenabrieb")).toEqual({ name: "Zitrone", amount: 1 });
    expect(as("Orangenschale", 2)).toEqual({ name: "Orangen", amount: 2 });
  });

  it("keeps ready-made goods and other things", () => {
    expect(as("Zitronensaft", 200, "ml")).toBeUndefined();
    expect(as("Zitronensaft")).toBeUndefined();
    expect(as("Zitronenschale", 1, "TL")).toBeUndefined();
    expect(as("Saft von Zitrone", 1, "EL")).toBeUndefined();
    expect(as("Eiweiß", 100, "g")).toBeUndefined();
    expect(as("Eigelb, gekocht", 1)).toBeUndefined();
    expect(as("Eiweißpulver", 30)).toBeUndefined();
    expect(as("Eierlikör", 1)).toBeUndefined();
    expect(as("Eigelbnudeln", 1)).toBeUndefined();
    expect(as("Saft von Äpfeln")).toBeUndefined();
    expect(as("Zitronenmelisse")).toBeUndefined();
    expect(as("Orangensaft", 1)).toBeUndefined();
    expect(as("Saft einer Zitrone", 2)).toBeUndefined();
    expect(as("Saft einer Zitrone, frisch gepresst")).toBeUndefined();
    expect(as("Zitronenscheiben")).toBeUndefined();
    expect(as("Zitrone", 2)).toBeUndefined();
  });
});

describe("eggs needed for yolks and whites", () => {
  const y = (amount: number, ...recipes: string[]) => ({ part: "yolk" as const, amount, recipes });
  const w = (amount: number, ...recipes: string[]) => ({ part: "white" as const, amount, recipes });
  it("merges yolk and white of the same recipe", () => {
    expect(eggsNeeded([y(2, "Cake"), w(2, "Cake")])).toBe(2);
    expect(eggsNeeded([y(3, "Cake"), w(2, "Cake")])).toBe(3);
  });
  it("shares one egg per recipe that is on both lines", () => {
    // A: 1 yolk and 3 whites, B: 3 yolks. The list has "4 Eigelb · A, B" and "3 Eiweiß · A": 6 eggs, not 4 (only A is shared).
    expect(eggsNeeded([y(4, "A", "B"), w(3, "A")])).toBe(6);
    expect(eggsNeeded([y(2, "A", "B"), w(2, "A", "B")])).toBe(2);
    expect(eggsNeeded([y(1, "A"), w(2, "A", "B")])).toBe(2);
    expect(eggsNeeded([y(3, "A", "B"), w(2, "A", "B")])).toBe(3);
  });
  it("counts a recipe once when several lines name it", () => {
    expect(eggsNeeded([y(1, "A"), y(1, "A"), w(1, "A")])).toBe(2);
  });
  it("shares a recipe only once across several pairs of lines", () => {
    // A: 1 yolk and 2 whites, B: 3 yolks. Without the set of used recipes the second white line would share A again: 4 instead of 5.
    expect(eggsNeeded([y(4, "A", "B"), w(1, "A"), w(1, "A")])).toBe(5);
  });
  it("does not merge different recipes or lines without a recipe", () => {
    expect(eggsNeeded([y(2, "A"), w(2, "B")])).toBe(4);
    expect(eggsNeeded([y(1), w(1)])).toBe(2);
    expect(eggsNeeded([y(2, "A"), y(1, "B")])).toBe(3);
  });
});

describe("the plan's items", () => {
  it("2 Eigelb + 2 Eiweiß of one recipe are 2 Eier", () => {
    const items = shopItemsFromList("- [ ] 2 Eigelb · Cake\n- [ ] 2 Eiweiß · Cake\n");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "Eier", amount: 2 });
  });
  it("shares eggs of lines without an amount per recipe", () => {
    expect(shopItemsFromList("- [ ] Eigelb · A, B\n- [ ] Eiweiß · A, B\n")[0]).toMatchObject({
      name: "Eier",
      amount: 2,
    });
    expect(shopItemsFromList("- [ ] Eigelb · A\n- [ ] Eiweiß · A, B\n")[0]).toMatchObject({ name: "Eier", amount: 2 });
  });
  it("counts a line without an amount once per recipe", () => {
    const one = (text: string) => shopItemsFromList(text)[0];
    expect(one("- [ ] Saft einer Zitrone · A, B\n")).toMatchObject({ name: "Zitronen", amount: 2 });
    expect(one("- [ ] Saft von 2 Zitronen · A, B\n")).toMatchObject({ name: "Zitronen", amount: 4 });
    expect(one("- [ ] Zitronenabrieb · A, B\n")).toMatchObject({ amount: 2 });
    expect(one("- [ ] Eigelb · A, B\n")).toMatchObject({ name: "Eier", amount: 2 });
    expect(one("- [ ] 3 Eigelb · A, B\n")).toMatchObject({ name: "Eier", amount: 3 });
  });
  it("leaves a count in the note alone", () => {
    expect(as("Eiweiß (von 3 Eiern)")).toBeUndefined();
    expect(as("Eigelb, von zwei Eiern")).toBeUndefined();
    expect(as("Eiweiß, von einem Ei")).toMatchObject({ name: "Eier", amount: 1 });
  });
  it("adds to plain eggs", () => {
    const items = shopItemsFromList("- [ ] 3 Eier · A\n- [ ] 1 Eigelb · B\n");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ amount: 4 });
  });
  it("reads the juice of a lemon as a lemon and adds to lemons", () => {
    const items = shopItemsFromList("- [ ] Saft einer Zitrone · A\n- [ ] 2 Zitronen · B\n");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ amount: 3 });
  });
  it("keeps ready-made juice and zest with a unit", () => {
    const items = shopItemsFromList("- [ ] 200 ml Zitronensaft · A\n- [ ] 1 TL Zitronenschale · B\n");
    expect(items.map((i) => i.name).sort()).toEqual(["Zitronensaft", "Zitronenschale"]);
  });
});
