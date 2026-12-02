// The language of a Stores note when it holds a stops table, a stops heading or place keys but no price book (#322, ADR 0012 D15): without it a
// note with only the stops section would take the device language and turn bilingual after every sync.
import { describe, expect, it } from "vitest";
import { linesOf } from "../src/noteSections";
import { detectNoteLang } from "../src/storesNote";

const lang = (text: string) => detectNoteLang(linesOf(text));
const EN = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const DE = "| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |\n| --- | --- | --- | --- | --- | --- |\n";

describe("detectNoteLang with stops", () => {
  it("reads the header of the stops table", () => {
    expect(lang(`# Stores\n\n## Filialen\n\n${EN}| Penny | P | | | 1234 | auto |\n`)).toBe("en");
    expect(lang(`# Stores\n\n## Branches\n\n${DE}| Penny | P | | | 1234 | auto |\n`)).toBe("de");
  });
  it("reads the heading when the table does not say", () => {
    expect(lang("# X\n\n## Filialen\n")).toBe("de");
    expect(lang("# X\n\n## Branches\n")).toBe("en");
    expect(lang("# X\n\n## Branches\n\n| Store | Use |\n| --- | --- |\n| A | ja |\n")).toBe("en");
  });
  it("reads the place keys of the front matter before the labels and the title", () => {
    expect(lang("---\nort: Köln\n---\n# Stores\n")).toBe("de");
    expect(lang("---\numkreis: 10\n---\n# Stores\n")).toBe("de");
    expect(lang("---\nplace: Köln\n---\n# Läden\n")).toBe("en");
    expect(lang("---\nradius: 10\n---\n# Läden\n")).toBe("en");
  });
  it("still has no language for a note that shows none", () => {
    expect(lang("# Anything\n")).toBeUndefined();
  });
  it("ignores a stops heading inside code", () => {
    expect(lang("# Stores\n\n```\n## Filialen\n```\n")).toBe("en");
  });
});
