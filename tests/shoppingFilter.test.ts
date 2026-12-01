// Showing only one recipe's lines on the shopping list page (#248): which lines belong to a recipe. Self-written lists.
import { describe, expect, it } from "vitest";
import { shoppingView, readShoppingRows } from "../src/shoppingEdit";
import { activeFilter, filterView, rowIsFor } from "../src/shoppingFilter";

const NOTE = `# Shopping list

- [ ] 500 g Mehl · Banana Bread, Pizza
- [ ] 3 Bananen · Banana Bread
- [ ] 1 Hefe · Pizza
- [x] 2 Eier · Banana Bread
- [x] 1 Brot · Pizza
- [ ] Spülmittel

## Market

- [ ] 1 Gurke · Salad
- [ ] 100 g Butter · Banana Bread
`;
const view = () => shoppingView(NOTE);
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("rowIsFor", () => {
  const rows = readShoppingRows(NOTE);
  it("counts a line for each recipe it is for", () => {
    const flour = rows.find((r) => r.name === "Mehl")!;
    expect(rowIsFor(flour, "Banana Bread")).toBe(true);
    expect(rowIsFor(flour, "Pizza")).toBe(true);
    expect(rowIsFor(flour, "Salad")).toBe(false);
  });
  it("never counts a line added by hand", () => {
    expect(
      rowIsFor(
        rows.find((r) => r.name === "Spülmittel")!,
        "Banana Bread",
      ),
    ).toBe(false);
  });
});

describe("filterView", () => {
  it("is the view itself without a recipe", () => {
    const v = view();
    expect(filterView(v, null)).toBe(v);
  });
  it("keeps the open and done lines of the recipe, merged lines included", () => {
    const f = filterView(view(), "Banana Bread");
    expect(f.groups.map((g) => names(g.rows))).toEqual([["Mehl", "Bananen"], ["Butter"]]);
    expect(names(f.done)).toEqual(["Eier"]);
    expect(f.open).toBe(3);
  });
  it("leaves out sections without a line of the recipe", () => {
    const f = filterView(view(), "Pizza");
    expect(f.groups.map((g) => names(g.rows))).toEqual([["Mehl", "Hefe"]]);
    expect(names(f.done)).toEqual(["Brot"]);
  });
  it("does not change the view it is given", () => {
    const v = view();
    const before = structuredClone(v);
    filterView(v, "Salad");
    expect(v).toEqual(before);
  });
  it("is empty of open lines for a recipe that only has done lines", () => {
    const f = filterView(shoppingView("- [x] 1 Brot · Soup\n- [ ] 2 Eier · Cake\n"), "Soup");
    expect(f.groups).toEqual([]);
    expect(f.open).toBe(0);
    expect(names(f.done)).toEqual(["Brot"]);
  });
});

describe("activeFilter", () => {
  it("keeps a recipe that has only done lines left", () => {
    expect(activeFilter(shoppingView("- [x] 1 Brot · Soup\n- [ ] 2 Eier · Cake\n"), "Soup")).toBe("Soup");
  });
  it("keeps a recipe of the lines and drops one that is gone", () => {
    expect(activeFilter(view(), "Pizza")).toBe("Pizza");
    expect(activeFilter(view(), "Soup")).toBeNull();
    expect(activeFilter(view(), null)).toBeNull();
  });
});
