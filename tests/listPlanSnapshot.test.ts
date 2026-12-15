// Keeping the plan of the shopping list while rows are checked off (#646). Self-written lists.
import { describe, expect, it } from "vitest";
import { listItems } from "../src/shopPlanItems";
import { snapshotOf, stillValid } from "../src/listPlanSnapshot";

const L = "- [ ] 1 l Milch\n- [ ] 200 g Mehl\n- [ ] 3 Eier\n- [ ] 300 g Mehl\n";
const snap = snapshotOf(listItems(L));
const still = (text: string) => stillValid(snap, listItems(text));

describe("stillValid", () => {
  it("keeps the plan when rows are only checked off and no amount changes", () => {
    expect(still("- [x] 1 l Milch\n- [ ] 200 g Mehl\n- [ ] 3 Eier\n- [ ] 300 g Mehl\n")).toBe(true);
    expect(still("- [x] 1 l Milch\n- [x] 200 g Mehl\n- [x] 3 Eier\n- [x] 300 g Mehl\n")).toBe(true);
  });
  it("plans again when checking off changes an item's amount (one of two rows of an item)", () => {
    expect(still("- [ ] 1 l Milch\n- [x] 200 g Mehl\n- [ ] 3 Eier\n- [ ] 300 g Mehl\n")).toBe(false);
  });
  it("plans again for an added row, an edited row and a new item", () => {
    expect(still(L + "- [ ] Brot\n")).toBe(false);
    expect(still(L.replace("3 Eier", "4 Eier"))).toBe(false);
    expect(still(L + "- [ ] 1 l Milch\n")).toBe(false);
  });
  it("is back to the snapshot when a row is unchecked again to the same state", () => {
    expect(still(L)).toBe(true);
  });
  it("plans again for a line the snapshot did not know, even when the items look the same", () => {
    expect(still("- [ ] 1000 ml Milch\n- [ ] 200 g Mehl\n- [ ] 3 Eier\n- [ ] 300 g Mehl\n")).toBe(false);
  });
  it("holds the text the plan is made from: the open lines only", () => {
    expect(snap.text).toBe(L.trimEnd());
    expect(snapshotOf(listItems("# List\n\n- [x] 1 Brot\n- [ ] 1 l Milch\n")).text).toBe("- [ ] 1 l Milch");
  });
});
