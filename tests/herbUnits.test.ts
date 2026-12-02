// The units of herbs and fl oz that the parser reads since #238 (units and packs): scaling, plural forms, merge on the list.
import { describe, expect, it } from "vitest";
import { scaleLine } from "../src/quantities";
import { shopItemsFromList } from "../src/shopPlanItems";

const text = (line: string, factor: number): string =>
  scaleLine(line, factor, "de")
    .map((p) => p.text)
    .join("");

describe("units of herbs and fl oz", () => {
  it("scales with the plural form", () => {
    expect(text("1 Stiel Dill", 3)).toBe("3 Stiele Dill");
    expect(text("1 Topf Basilikum", 2)).toBe("2 Töpfe Basilikum");
    expect(text("1 Stängel Sellerie", 2)).toBe("2 Stängel Sellerie");
    expect(text("1 stalk celery", 2)).toBe("2 stalks celery");
    expect(text("2 fl oz milk", 2)).toBe("4 fl oz milk");
  });

  it("merges the forms of one unit into one need", () => {
    const [it] = shopItemsFromList("- [ ] 1 Topf Basilikum\n- [ ] 2 Töpfe Basilikum\n");
    expect(it).toMatchObject({ key: "basilikum", amount: 3 });
  });
});
