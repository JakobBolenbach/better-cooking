// Issue #293: store and market names are cleaned first and defused last (nothing is removed from a defused text), the title
// regression of #290, and the one list of recipe fields to unescape.
import { describe, expect, it } from "vitest";
import { storeHeading } from "../src/storesCells";
import { applyStoresEdit } from "../src/storesEdit";
import { parseStoresNote, storeId } from "../src/storesNote";
import { cleanStoreName } from "../src/shopping";
import { cleanTitle } from "../src/lineEscape";
import { recipeAsData } from "../src/stepIngredients";
import { texts } from "../src/translate";
import { schemaFromRecipe } from "../src/improveProposal";
import { parseRecipe } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { makeNoteFormat } from "../src/noteFormat";

const NOTE = "# Stores\n\n## Lidl\n- Place: Berlin\n";
/** What `defuseInline` keeps out of a line, also with the characters a bracket removal would have glued together. */
const live = (text: string): string[] =>
  [/\[\[/, /\]\]/, /\]\(/, /<[a-z!/?%]/i, /%%/, /::/, /\b(obsidian|javascript|data|file):/i]
    .filter((r) => r.test(text))
    .map(String);
const GLUE = ["<[img src=https://x/p.gif>", "%[%", ":[:", "[[a]]", "![[x]]", "x<#img src=y>", "<(img)>", "k:[: v"];

const save = (name: string, extra: object = {}) =>
  applyStoresEdit(NOTE, { kind: "saveStore", name, ...extra } as never, "en");

describe("store heading: clean first, defuse last (#293)", () => {
  for (const t of GLUE) {
    it(`writes nothing live for ${JSON.stringify(t)}`, () => {
      const out = save(t);
      const heading = out.split("\n").find((l) => /^## /.test(l) && !l.includes("Lidl")) ?? "";
      expect(heading.length).toBeGreaterThan(3);
      expect(live(heading), heading).toEqual([]);
    });
  }

  it("the payload of the issue does not become an image tag", () => {
    const { heading, clean } = storeHeading("<[img src=https://x/p.gif>");
    expect(clean).toBe("<img src=https://x/p.gif>");
    expect(heading).toBe("< img src=https://x/p.gif>");
    expect(save("<[img src=https://x/p.gif>")).toContain("\n## < img src=https://x/p.gif>\n");
  });

  it("a market label as store name and place stays text and can be read back", () => {
    const label = "REWE Markt <[img src=https://x/p.gif> %[%";
    const out = save(label, { place: { from: "", to: label } });
    for (const l of out
      .split("\n")
      .filter((x) => /^(## |- Place)/.test(x) && !x.includes("Lidl") && !x.includes("Berlin")))
      expect(live(l), l).toEqual([]);
    const store = parseStoresNote(out).stores.find((s) => s.id !== storeId("Lidl"));
    expect(store?.id).toBe(storeId(storeHeading(label).clean));
    expect(applyStoresEdit(out, { kind: "saveStore", name: label, was: label }, "en")).toBe(out);
  });

  it("the heading is at most 40 characters even when the defuse makes the text longer", () => {
    const t = "`".repeat(30);
    const { heading, clean } = storeHeading(t);
    expect(heading.length).toBeLessThanOrEqual(40);
    expect(cleanStoreName(heading)).toBe(heading);
    expect(clean.length).toBeLessThan(30);
  });

  it("a rename writes the rows' store cell once defused, not twice", () => {
    const withRow = `${NOTE}\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Lidl | Milch |  | 1,09 € | 1 l |  |  |  |  |\n`;
    const out = applyStoresEdit(withRow, { kind: "saveStore", name: "a `b`", was: "Lidl" }, "en");
    expect(out).toContain("| a \\`b\\` |");
    expect(out).not.toContain("\\\\\\`");
  });
});

describe("cleanTitle trims both ends (#290 regression, #293)", () => {
  for (const t of ["* Teig", "** Teig**", " ** Teig:** ", "*  *Teig*:"]) {
    it(`${JSON.stringify(t)} has no leading space`, () => expect(cleanTitle(t)).toBe("Teig"));
  }
});

describe("recipeAsData: one list of fields to unescape (#293)", () => {
  const fmt = makeNoteFormat("en").format;
  const opts = { today: "2026-12-02", format: fmt };
  const r = {
    title: "x `t`",
    description: "x `d`",
    category: "Soup `c`",
    result: "4 `y`",
    author: "A `a`",
    ingredients: ["1 Egg"],
    steps: [{ text: "Whisk `s`" }],
    tips: ["Tip `p`"],
    images: [],
  };
  const back = parseRecipe("x.md", recipeNote(r, opts), 0, fmt.fields);

  it("note text loses the tick escape, frontmatter fields stay as read", () => {
    const d = recipeAsData(back);
    expect(d.title).toBe("x `t`");
    expect(d.description).toBe("x `d`");
    expect(d.tips).toEqual(["Tip `p`"]);
    expect(d.category).toBe(back.category);
    expect(d.result).toBe(back.result);
    expect(d.author).toBe(back.author);
  });

  it("a backslash before a tick in category or yield survives translation and improvement", () => {
    const own = { ...back, category: "a \\` b", result: "2 \\` c" };
    expect(texts(own).category).toBe("a \\` b");
    expect(texts(own).yield).toBe("2 \\` c");
    const s = schemaFromRecipe(own);
    expect(s.category).toBe("a \\` b");
    expect(s.result).toBe("2 \\` c");
  });

  it("both users take the same note text", () => {
    const t = texts(back);
    const s = schemaFromRecipe(back);
    expect([t.title, t.description, t.tips]).toEqual([s.title, s.description, s.tips]);
  });
  it("a rename with a Prices line and backticks in the name keeps one tick escape and no live backtick in the link", () => {
    const note = "# Stores\n\n## Lidl\n- Place: Berlin\n- Prices: [[Preise/Lidl]]\n";
    const name = "M `$=x` ";
    const out = applyStoresEdit(note, { kind: "saveStore", name, was: "Lidl" } as never, "en");
    const lines = out.split("\n");
    expect(lines).toContain("## M \\`$=x\\`");
    const prices = lines.find((l) => l.startsWith("- Prices:")) ?? "";
    expect(prices).toBe("- Prices: [[Preise/M $=x]]");
    expect(prices).not.toContain("`");
    expect(parseStoresNote(out).stores[0].name).toBe("M `$=x`");
  });

  it("a name with backticks is read back as plain text from its heading", () => {
    const out = save("A `b` c");
    expect(parseStoresNote(out).stores.map((x) => x.name)).toContain("A `b` c");
    expect(
      save("A `b` c")
        .split("\n")
        .filter((l) => l.startsWith("## A")),
    ).toEqual(["## A \\`b\\` c"]);
    expect(applyStoresEdit(out, { kind: "saveStore", name: "A `b` c", was: "A `b` c" } as never, "en")).toBe(out);
  });
});
