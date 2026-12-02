// The minimum input of the shopping plan (#330, owner input 6): place, used stop or hand-priced store.
import { describe, expect, it } from "vitest";
import { needsInput, placeOfText } from "../src/nearHint";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PLACE = '---\nplace: "50667 Köln"\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n';

describe("needsInput", () => {
  it("is true for no note and for a note without place, stop or store", () => {
    expect(needsInput("")).toBe(true);
    expect(needsInput("# Stores\n")).toBe(true);
    expect(needsInput("# Stores\n\n## Tips\n\nSome text\n")).toBe(true);
  });
  it("is false with a place that has coordinates", () => {
    expect(needsInput(`${PLACE}# Stores\n`)).toBe(false);
  });
  it("is true for a place text without coordinates (nothing to search from)", () => {
    expect(needsInput('---\nplace: "Köln"\n---\n# Stores\n')).toBe(true);
  });
  it("is false with a stop that is not switched off, true when every stop is off", () => {
    const row = (use: string) =>
      `# Stores\n\n## Branches\n\n${HEAD}| Penny | Penny A | Weg 1 | 52.53000, 13.41000 | 1111 | ${use} |\n`;
    expect(needsInput(row("auto"))).toBe(false);
    expect(needsInput(row("yes"))).toBe(false);
    expect(needsInput(row("no"))).toBe(true);
  });
  it("is false with a store of a legacy section (a chain store is a stop)", () => {
    expect(needsInput("# Stores\n\n## Aldi Nord\n- Chain: aldi-nord\n")).toBe(false);
  });
  it("is false with a store the user prices by hand, also one named only in the price book", () => {
    expect(needsInput("# Stores\n\n## Bakery\n- Place: Hamm\n")).toBe(false);
    expect(
      needsInput("# Stores\n\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Bakery | Brot | 3,50 |\n"),
    ).toBe(false);
  });
  it("reads the German keys too", () => {
    expect(needsInput('---\nort: "Köln"\nort-koordinaten: [50.94, 6.96]\n---\n# Läden\n')).toBe(false);
  });
});

describe("placeOfText", () => {
  it("gives the place, its coordinates and the radius of the front matter", () => {
    expect(placeOfText(`${PLACE}# Stores\n`)).toMatchObject({
      text: "50667 Köln",
      coords: { lat: 50.94, lng: 6.96 },
      radius: 15,
    });
  });
  it("gives the default radius for a note without one", () => {
    expect(placeOfText("# Stores\n")).toMatchObject({ radius: 15, invalid: [] });
  });
});
