import { describe, expect, it } from "vitest";
import {
  applyChoices,
  chooseCandidates,
  effectiveChoices,
  parseProductChoices,
  type ProductChoice,
} from "../src/productChoices";
import { applyStoresEdit, reservedStoreName } from "../src/storesEdit";
import { parseStoresNote } from "../src/storesNote";

describe("duplicates and stores", () => {
  const table = (rows: string) =>
    `## Produktwahl\n\n| Artikel | Laden | Produkt | Wahl |\n| --- | --- | --- | --- |\n${rows}`;
  it("renaming a store on the Stores page keeps its choices holding", () => {
    const note = `# Läden\n\n## Lidl\n- Ort: Berlin\n\n${table("| Mehl | Lidl | Mehl 1 kg | nein |\n| Mehl | Aldi | Mehl 2 kg | ja |\n")}`;
    const next = applyStoresEdit(note, { kind: "saveStore", name: "Lidl Nord", was: "Lidl" }, "de");
    expect(next).toContain("## Lidl Nord");
    const m = effectiveChoices(parseProductChoices(next), "Mehl", "Lidl Nord");
    expect(Object.fromEntries(m)).toEqual({ "mehl 1 kg": "no" });
    expect(parseProductChoices(next).map((c) => c.store)).toEqual(["Lidl Nord", "Aldi"]);
  });
  it("removing a store takes its choices with it, the others stay", () => {
    const note = `# Läden\n\n## Lidl\n- Ort: Berlin\n\n${table("| Mehl | Lidl | Mehl 1 kg | nein |\n| Mehl | Aldi | Mehl 2 kg | ja |\n")}`;
    const next = applyStoresEdit(note, { kind: "removeStore", name: "Lidl" }, "de");
    expect(parseProductChoices(next)).toEqual([{ item: "Mehl", store: "Aldi", product: "Mehl 2 kg", choice: "yes" }]);
  });
});

describe("reading", () => {
  const NOTE = `# Stores

## Lidl
- Place: Berlin

## Prices

| Store | Item | Price |
| --- | --- | --- |
| Lidl | Milk | 1,09 |

## Product choices

| Item | Store | Product | Choice |
| --- | --- | --- | --- |
| Zwiebeln | Lidl | Gemüsezwiebeln 2 kg | yes |
`;
  it("the heading is a reserved store name, in both languages", () => {
    expect(reservedStoreName("Produktwahl")).toBe(true);
    expect(reservedStoreName("product choices")).toBe(true);
  });
  it("the section is no store and leaves the stores and the price book as they are", () => {
    const parsed = parseStoresNote(NOTE);
    expect(parsed.stores.map((x) => x.name)).toEqual(["Lidl"]);
    expect(parsed.prices.map((p) => p.row)).toHaveLength(1);
    expect(parseStoresNote(NOTE.replace(/## Product choices[\s\S]*$/, "")).prices.map((p) => p.row)).toEqual(
      parsed.prices.map((p) => p.row),
    );
  });
  it("an empty section of the heading alone is no store either", () => {
    expect(parseStoresNote("# Stores\n\n## Lidl\n\n## Product choices\n").stores.map((x) => x.name)).toEqual(["Lidl"]);
  });
  it("reads a table in its own column order, with an extra column", () => {
    const t =
      "## Product choices\n\n| Choice | Product | Store | Item | Note |\n| --- | --- | --- | --- | --- |\n| no | Weizenmehl | Lidl | Mehl | mine |\n";
    expect(parseProductChoices(t)).toEqual([{ item: "Mehl", store: "Lidl", product: "Weizenmehl", choice: "no" }]);
  });
  it("the choice of the user beats one of the AI in any order of duplicate rows", () => {
    for (const rows of [
      "| Mehl | Lidl | Mehl 1 kg | ki-nein |\n| Mehl | Lidl | Mehl 1 kg | ja |\n",
      "| Mehl | Lidl | Mehl 1 kg | ja |\n| Mehl | Lidl | Mehl 1 kg | ki-nein |\n",
    ]) {
      const t = `## Produktwahl\n\n| Artikel | Laden | Produkt | Wahl |\n| --- | --- | --- | --- |\n${rows}`;
      expect(Object.fromEntries(effectiveChoices(parseProductChoices(t), "Mehl", "Lidl"))).toEqual({
        "mehl 1 kg": "yes",
      });
    }
  });
  it("reads German headers and words, and CRLF endings", () => {
    const t =
      "## Produktwahl\r\n\r\n| Artikel | Laden | Produkt | Wahl |\r\n| --- | --- | --- | --- |\r\n| Mehl | Lidl | Mehl 1 kg | ja |\r\n";
    expect(parseProductChoices(t)).toEqual([{ item: "Mehl", store: "Lidl", product: "Mehl 1 kg", choice: "yes" }]);
  });
  it("ignores a table inside a code fence", () => {
    const t =
      "```\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| A | Lidl | B | yes |\n```\n";
    expect(parseProductChoices(t)).toEqual([]);
  });
  it("skips rows it cannot read", () => {
    const t =
      "## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Mehl | Lidl | A | maybe |\n| | Lidl | B | yes |\n| Mehl | Lidl | C | ki-ja |\n";
    expect(parseProductChoices(t)).toEqual([{ item: "Mehl", store: "Lidl", product: "C", choice: "ai-yes" }]);
  });
});

describe("applying the choices", () => {
  const c = (product: string, choice: ProductChoice["choice"], item = "Zwiebeln", store = "Lidl"): ProductChoice => ({
    item,
    store,
    product,
    choice,
  });
  const a = { title: "Zwiebeln 1 kg" };
  const b = { title: "Gemüsezwiebeln 2 kg" };
  const odd = { title: "Perlzwiebeln im Glas" };
  const pool = [a, b, odd];
  it("no drops a product (by folded title), also for next week's offer with other casing", () => {
    expect(applyChoices([a, b], pool, [c("zwiebeln 1 KG", "no")], "Zwiebel", "lidl")).toEqual([b]);
  });
  it("yes is the only candidate, even one the matching did not find", () => {
    expect(applyChoices([a, b], pool, [c("Perlzwiebeln im Glas", "yes")], "Zwiebeln", "Lidl")).toEqual([odd]);
  });
  it("yes falls back to the matching when the store has no such product, and a no beats a yes", () => {
    expect(applyChoices([a, b], pool, [c("Gone", "yes")], "Zwiebeln", "Lidl")).toEqual([a, b]);
    expect(
      applyChoices([a, b], pool, [c("Zwiebeln 1 kg", "yes"), c("Zwiebeln 1 kg", "no")], "Zwiebeln", "Lidl"),
    ).toEqual([b]);
  });
  it("ai-no ranks last and is taken, marked, only when no other candidate is usable", () => {
    const ai = [c("Zwiebeln 1 kg", "ai-no")];
    expect(chooseCandidates([a, b], pool, ai, "Zwiebeln", "Lidl")).toEqual({ picked: [b], passed: [], marked: [] });
    expect(chooseCandidates([a], pool, ai, "Zwiebeln", "Lidl")).toEqual({ picked: [a], passed: [], marked: [a] });
    const onlyA = (p: { title: string }) => p === a;
    expect(chooseCandidates([a, b], pool, ai, "Zwiebeln", "Lidl", (p) => !onlyA(p))).toMatchObject({ picked: [b] });
    expect(chooseCandidates([a, b], pool, ai, "Zwiebeln", "Lidl", onlyA)).toEqual({
      picked: [b, a],
      passed: [],
      marked: [a],
    });
  });
  it("ai-yes ranks first, the others are kept as passed over, and a yes of the user beats it", () => {
    const ai = [c("Gemüsezwiebeln 2 kg", "ai-yes")];
    expect(chooseCandidates([a, b], pool, ai, "Zwiebeln", "Lidl")).toEqual({ picked: [b], passed: [a], marked: [] });
    const both = [...ai, c("Zwiebeln 1 kg", "yes")];
    expect(chooseCandidates([a, b], pool, both, "Zwiebeln", "Lidl")).toEqual({ picked: [a], passed: [b], marked: [] });
  });
  it("only counts the choices of this item and store", () => {
    const other = [c("Zwiebeln 1 kg", "no", "Mehl"), c("Zwiebeln 1 kg", "no", "Zwiebeln", "Aldi")];
    expect(applyChoices([a, b], pool, other, "Zwiebeln", "Lidl")).toEqual([a, b]);
  });
  it("a choice of the user overrides an ai one", () => {
    const m = effectiveChoices([c("X", "ai-yes"), c("X", "no"), c("Y", "no"), c("Y", "ai-yes")], "Zwiebeln", "Lidl");
    expect(Object.fromEntries(m)).toEqual({ x: "no", y: "no" });
  });
});
