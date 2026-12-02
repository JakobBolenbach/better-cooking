import { describe, expect, it } from "vitest";
import {
  applyChoiceEdit,
  applyChoices,
  chooseCandidates,
  editProductChoices,
  effectiveChoices,
  parseProductChoices,
  type ChoiceEdit,
  type ProductChoice,
} from "../src/productChoices";
import { parseStoresNote } from "../src/storesNote";
import { applyStoresEdit, reservedStoreName } from "../src/storesEdit";

const yes: ChoiceEdit = { kind: "set", item: "Zwiebeln", store: "Lidl", product: "Gemüsezwiebeln 2 kg", choice: "yes" };

const NOTE = `# Stores

## Lidl
- Place: Berlin
- Tip: Plus card

## Prices

| Store | Item | Price |
| --- | --- | --- |
| Lidl | Milk | 1,09 |
`;

describe("writing", () => {
  it("creates the section with its table at the end, in the device language for a note without language", () => {
    const out = applyChoiceEdit("# Stores\n", yes, "en");
    expect(out).toBe(
      "# Stores\n\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Zwiebeln | Lidl | Gemüsezwiebeln 2 kg | yes |\n",
    );
    expect(applyChoiceEdit("", yes, "de")).toContain("## Produktwahl\n\n| Artikel | Laden | Produkt | Wahl |");
    expect(applyChoiceEdit("", yes, "de")).toContain("| ja |");
  });
  it("uses the language of the note", () => {
    const de = "# Läden\n\n## Preise\n\n| Laden | Artikel | Preis |\n| --- | --- | --- |\n| Lidl | Milch | 1,09 |\n";
    expect(applyChoiceEdit(de, yes, "en")).toContain("## Produktwahl");
  });
  it("keeps every other line byte for byte and adds the rows below the table", () => {
    const once = applyChoiceEdit(NOTE, yes, "en");
    expect(once.startsWith(NOTE.trimEnd())).toBe(true);
    const twice = applyChoiceEdit(once, { ...yes, item: "Mehl", product: "Weizenmehl", choice: "no" }, "en");
    expect(twice.startsWith(once.trimEnd())).toBe(true);
    expect(parseProductChoices(twice).map((c) => `${c.item}/${c.choice}`)).toEqual(["Zwiebeln/yes", "Mehl/no"]);
  });
  it("does not change the stores or the price book, and the section is no store", () => {
    const before = parseStoresNote(NOTE);
    const after = parseStoresNote(applyChoiceEdit(NOTE, yes, "en"));
    expect(after.stores.map((s) => s.id)).toEqual(before.stores.map((s) => s.id));
    expect(after.prices.map((p) => p.row)).toEqual(before.prices.map((p) => p.row));
  });
  it("an empty section of the heading alone is no store either", () => {
    expect(parseStoresNote("# Stores\n\n## Lidl\n\n## Product choices\n").stores.map((x) => x.name)).toEqual(["Lidl"]);
  });
  it("changes a choice in place and does not duplicate it (same key by item key, store id, folded title)", () => {
    const a = applyChoiceEdit("", yes, "en");
    const b = applyChoiceEdit(
      a,
      { ...yes, item: "Zwiebel", store: "lidl", product: "GEMÜSEZWIEBELN 2 kg!", choice: "no" },
      "en",
    );
    expect(parseProductChoices(b)).toHaveLength(1);
    expect(parseProductChoices(b)[0].choice).toBe("no");
    expect(b.match(/\| no \|/g)).toHaveLength(1);
  });
  it("the same choice again writes nothing", () => {
    const a = applyChoiceEdit("", yes, "en");
    expect(editProductChoices(a, yes, "en")).toEqual({ text: a, reason: "noop" });
  });
  it("an ai choice never replaces a choice of the user, a choice of the user replaces an ai one", () => {
    const a = applyChoiceEdit("", yes, "en");
    expect(editProductChoices(a, { ...yes, choice: "ai-no" }, "en").reason).toBe("noop");
    const ai = applyChoiceEdit("", { ...yes, choice: "ai-yes" }, "en");
    expect(parseProductChoices(applyChoiceEdit(ai, { ...yes, choice: "no" }, "en"))[0].choice).toBe("no");
    expect(parseProductChoices(applyChoiceEdit(ai, { ...yes, choice: "ai-no" }, "en"))[0].choice).toBe("ai-no");
  });
  it("removes a choice, and clearAi removes only the ai rows", () => {
    let t = applyChoiceEdit("", yes, "en");
    t = applyChoiceEdit(t, { ...yes, product: "Zwiebeln 1 kg", choice: "ai-no" }, "en");
    expect(parseProductChoices(applyChoiceEdit(t, { kind: "clearAi" }, "en"))).toHaveLength(1);
    const removed = applyChoiceEdit(
      t,
      { kind: "remove", item: "zwiebeln", store: "LIDL", product: "Gemüsezwiebeln 2 kg" },
      "en",
    );
    expect(parseProductChoices(removed).map((c) => c.choice)).toEqual(["ai-no"]);
    expect(editProductChoices("# Stores\n", { kind: "clearAi" }, "en").reason).toBe("noop");
  });
  it("collapses duplicate rows of one key when it writes", () => {
    const dup = `${applyChoiceEdit("", yes, "en")}| Zwiebeln | Lidl | Gemüsezwiebeln 2 kg | no |\n`;
    expect(parseProductChoices(dup)).toHaveLength(2);
    expect(parseProductChoices(applyChoiceEdit(dup, yes, "en"))).toHaveLength(1);
  });
  it("defuses typed text, escapes pipes and keeps one line", () => {
    const t = applyChoiceEdit(
      "",
      { ...yes, item: "Zwiebeln", product: "A | B\n![[x]] [c](http://e.test) # d", store: "Lidl" },
      "en",
    );
    const row = t.split("\n").find((l) => l.startsWith("| Zwiebeln"))!;
    expect(row).not.toContain("![[");
    expect(row).not.toContain("](http");
    expect(row).toContain("A \\| B");
    expect(parseProductChoices(t)).toHaveLength(1);
    const lead = applyChoiceEdit("", { ...yes, product: "# Heading" }, "en");
    expect(lead).toContain("\\# Heading");
    expect(parseProductChoices(lead)[0].product).toBe("# Heading");
  });
  it("refuses unreadable input (empty item, store or product) and a fixed heading as store name", () => {
    for (const bad of [{ item: "" }, { store: " " }, { product: "" }])
      expect(editProductChoices("# Stores\n", { ...yes, ...bad }, "en").reason).toBe("noop");
    expect(reservedStoreName("Produktwahl")).toBe(true);
    expect(reservedStoreName("product choices")).toBe(true);
  });
  it("ignores a heading and a table inside code", () => {
    const fenced =
      "# Stores\n\n```\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Mehl | Lidl | X | no |\n```\n";
    expect(parseProductChoices(fenced)).toEqual([]);
    const out = applyChoiceEdit(fenced, yes, "en");
    expect(out.startsWith(fenced.trimEnd())).toBe(true);
    expect(parseProductChoices(out)).toHaveLength(1);
  });
  it("adds a table to an empty section and leaves a table of another shape alone", () => {
    const empty = "# Läden\n\n## Produktwahl\n\n## Other\ntext\n";
    const out = applyChoiceEdit(empty, yes, "de");
    expect(out).toBe(
      "# Läden\n\n## Produktwahl\n\n| Artikel | Laden | Produkt | Wahl |\n| --- | --- | --- | --- |\n| Zwiebeln | Lidl | Gemüsezwiebeln 2 kg | ja |\n\n## Other\ntext\n",
    );
    const other = "## Product choices\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n";
    expect(editProductChoices(other, yes, "en").reason).toBe("noop");
  });
  it("keeps CRLF endings and reads German headers and words", () => {
    const crlf =
      "# Läden\r\n\r\n## Produktwahl\r\n\r\n| Artikel | Laden | Produkt | Wahl |\r\n| --- | --- | --- | --- |\r\n| Mehl | Lidl | Weizenmehl | nein |\r\n";
    expect(parseProductChoices(crlf)).toEqual([{ item: "Mehl", store: "Lidl", product: "Weizenmehl", choice: "no" }]);
    const out = applyChoiceEdit(crlf, yes, "en");
    expect(out).not.toMatch(/[^\r]\n/);
    expect(out).toContain("| ja |");
  });
  it("places cells under the table's own column order and pads short rows", () => {
    const t =
      "## Product choices\n\n| Choice | Product | Store | Item | Note |\n| --- | --- | --- | --- | --- |\n| no | Weizenmehl | Lidl | Mehl | mine |\n";
    const out = applyChoiceEdit(t, yes, "en");
    expect(out).toContain("| yes | Gemüsezwiebeln 2 kg | Lidl | Zwiebeln |  |");
    expect(parseProductChoices(out)).toHaveLength(2);
  });
});

describe("duplicates and stores", () => {
  const table = (rows: string) =>
    `## Produktwahl\n\n| Artikel | Laden | Produkt | Wahl |\n| --- | --- | --- | --- |\n${rows}`;
  it("an ai choice never replaces a choice of the user, in any order of duplicate rows", () => {
    const ai = { kind: "set", item: "Mehl", store: "Lidl", product: "Mehl 1 kg", choice: "ai-yes" } as const;
    for (const rows of [
      "| Mehl | Lidl | Mehl 1 kg | ki-nein |\n| Mehl | Lidl | Mehl 1 kg | ja |\n",
      "| Mehl | Lidl | Mehl 1 kg | ja |\n| Mehl | Lidl | Mehl 1 kg | ki-nein |\n",
    ]) {
      const t = table(rows);
      expect(editProductChoices(t, ai, "de")).toEqual({ text: t, reason: "noop" });
    }
  });
  it("a choice of the user still collapses the duplicates", () => {
    const t = table("| Mehl | Lidl | Mehl 1 kg | ki-nein |\n| Mehl | Lidl | Mehl 1 kg | ja |\n");
    const next = applyChoiceEdit(
      t,
      { kind: "set", item: "Mehl", store: "Lidl", product: "Mehl 1 kg", choice: "no" },
      "de",
    );
    expect(parseProductChoices(next).map((c) => c.choice)).toEqual(["no"]);
  });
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
