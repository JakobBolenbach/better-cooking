// The structured Source cell `receipt [[note]]` (ADR 0014, part 5): read in either language, kept by every edit of the Stores page, written
// only for a target that exists, never through the defuse that breaks a link. These tests failed before the structured form existed.
import { describe, expect, it } from "vitest";
import { applyStoresEdit, type StoresEdit } from "../src/storesEdit";
import { formatSource, parseSource, type PriceFields } from "../src/storesCells";
import { parseStoresNote, plannerData } from "../src/storesNote";

const NOTE = `# Stores

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch |  | 1,09 € | 1 l |  |  | 2026-12-04 | receipt [[2026-12-04 REWE a1b2c3]] |
| Lidl | Butter |  | 1,99 € | 250 g |  |  | 2026-12-04 | Kassenbon |
`;

const entry = (text: string, i = 0) => parseStoresNote(text).prices[i];
const edit = (text: string, f: Partial<PriceFields>, i = 0, resolves?: (t: string) => boolean): string => {
  const e = entry(text, i);
  const change: StoresEdit = { kind: "editPrice", raw: e.raw, nth: e.nth, fields: { ...e.fields, ...f } };
  return applyStoresEdit(text, change, "en", resolves);
};

describe("parseSource", () => {
  it("reads the link after the word of the receipt source in either language", () => {
    expect(parseSource("receipt [[a b]]")).toEqual({ source: "receipt", appOnly: false, note: "a b" });
    expect(parseSource("Kassenbon [[a b]]")).toEqual({ source: "receipt", appOnly: false, note: "a b" });
    expect(parseSource("Beleg  [[x]] (app)")).toEqual({ source: "receipt", appOnly: true, note: "x" });
  });
  it("takes the target of a link with an alias or a heading", () => {
    expect(parseSource("receipt [[a b|my bon]]").note).toBe("a b");
    expect(parseSource("receipt [[a b#Lines]]").note).toBe("a b");
  });
  it("gives no link for the bare word, another source, or text around the link", () => {
    expect(parseSource("receipt").note).toBeUndefined();
    expect(parseSource("Kassenbon").note).toBeUndefined();
    expect(parseSource("flyer [[x]]")).toEqual({ source: "flyer [[x]]", appOnly: false });
    expect(parseSource("receipt from [[x]]").source).toBe("receipt from [[x]]");
    expect(parseSource("receipt [[]]").note).toBeUndefined();
  });
});

describe("formatSource", () => {
  it("writes the word of the note language and the link as it is, never defused", () => {
    expect(formatSource("receipt", false, "en", "a b")).toBe("receipt [[a b]]");
    expect(formatSource("receipt", true, "de", "a b")).toBe("Kassenbon [[a b]] (app)");
  });
  it("writes no link for another source or for a target that is no safe link text", () => {
    expect(formatSource("manual", false, "en", "a b")).toBe("manual");
    expect(formatSource("receipt", false, "en", "a]]b")).toBe("receipt");
    expect(formatSource("receipt", false, "en", "a|b")).toBe("receipt");
    expect(formatSource("receipt", false, "en", "a\nb")).toBe("receipt");
  });
});

describe("the row in the planner and on the page", () => {
  it("has the source receipt and the note on the fields; a hand row has no note", () => {
    const n = parseStoresNote(NOTE);
    expect(n.prices[0].fields).toMatchObject({ source: "receipt", note: "2026-12-04 REWE a1b2c3" });
    expect(n.prices[1].fields.note).toBeUndefined();
    expect(plannerData(n).prices.map((p) => p.source)).toEqual(["receipt", "receipt"]);
  });
});

describe("edit a row with a link", () => {
  it("keeps the link when another cell is edited", () => {
    const out = edit(NOTE, { price: "1,19" });
    expect(out).toContain("| receipt [[2026-12-04 REWE a1b2c3]] |");
    expect(out).toContain("| 1.19 |");
    expect(out).not.toContain("​");
  });
  it("keeps the link when the app-only box is ticked", () => {
    expect(edit(NOTE, { appOnly: true })).toContain("| receipt [[2026-12-04 REWE a1b2c3]] (app) |");
  });
  it("keeps a link whose target no longer exists when the row is edited (the row is a hand row then, the text stays)", () => {
    expect(edit(NOTE, { price: "1,19" }, 0, () => false)).toContain("[[2026-12-04 REWE a1b2c3]]");
  });
  it("takes the link away when the user picks another source", () => {
    const out = edit(NOTE, { source: "manual" });
    expect(out).toContain("| manual |");
    expect(out).not.toContain("[[");
  });
  it("keeps the link of a row written with the German word when another cell changes", () => {
    const out = edit(NOTE.replace("receipt [[", "Beleg [["), { store: "Penny" });
    expect(out).toContain("[[2026-12-04 REWE a1b2c3]]");
  });
  it("leaves a hand row with the word only as it is", () => {
    const out = edit(NOTE, { price: "2,09" }, 1);
    expect(out).toContain("| Kassenbon |");
    expect(parseStoresNote(out).prices[1].fields.note).toBeUndefined();
  });
});

describe("a link is written only for a target that exists", () => {
  const add = (note: string, resolves?: (t: string) => boolean) =>
    applyStoresEdit(
      NOTE,
      { kind: "addPrice", fields: { ...entry(NOTE, 1).fields, item: "Quark", source: "receipt", note } },
      "en",
      resolves,
    );
  it("writes the link of a new row when the target resolves", () => {
    expect(add("2026-12-05 Penny d4e5f6", (t) => t === "2026-12-05 Penny d4e5f6")).toContain(
      "| receipt [[2026-12-05 Penny d4e5f6]] |",
    );
  });
  it("writes the word only when the target does not resolve", () => {
    const out = add("nothing here", () => false);
    expect(out).toContain("Quark");
    expect(out).not.toContain("nothing here");
  });
  it("writes the word only when the text is not a safe link", () => {
    expect(add("a|b", () => true)).not.toContain("a|b");
  });
});
