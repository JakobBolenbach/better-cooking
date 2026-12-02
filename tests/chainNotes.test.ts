// The kinds of note in the prices folder and the chains old notes belong to (#327, ADR 0012 D1, D15): the key and the word of the format line are
// English and lower case in every note language, a note whose front matter a sync broke is still told from the new kind, and an old note at a chain's
// own path is old.
import { describe, expect, it } from "vitest";
import { baseOf, chainOfOldNote, chainsWithOldNotes, leftPaths, noteKind } from "../src/chainNotes";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";

const cat = (over: Partial<PriceCatalog["header"]> = {}): PriceCatalog => ({
  header: { chain: "penny", sources: [], misses: [], ...over },
  offers: [],
  regular: [],
});
const chainNote = (lang: "en" | "de" = "en", over: Partial<PriceCatalog["header"]> = {}) =>
  formatCatalog(cat({ format: "chain", ...over }), "Penny", lang);
const oldNote = (lang: "en" | "de" = "en") => formatCatalog(cat(), "Penny Köln", lang);

describe("noteKind", () => {
  it("none for an empty text, foreign without the marker, chain with the format line, old with the marker alone", () => {
    expect(noteKind(undefined)).toBe("none");
    expect(noteKind("  \n")).toBe("none");
    expect(noteKind("# my notes\n")).toBe("foreign");
    expect(noteKind("---\ntitle: x\n---\n# a note with front matter of its own\n")).toBe("foreign");
    expect(noteKind(chainNote())).toBe("chain");
    expect(noteKind(oldNote())).toBe("old");
  });
  it("a German note says `format: chain` too: the key and the word are English and lower case, whatever the note language", () => {
    const de = chainNote("de");
    expect(de).toMatch(/^format: chain$/m);
    expect(noteKind(de)).toBe("chain");
    expect(noteKind(oldNote("de"))).toBe("old");
  });
  it("no German key, no German value, no case variants", () => {
    for (const line of [
      "Format: chain",
      "format: Chain",
      "format: Kette",
      "Format: Kette",
      "format: CHAIN",
      "Format: kette",
    ]) {
      const text = oldNote().replace("chain: penny\n", `chain: penny\n${line}\n`);
      expect(noteKind(text), line).toBe("old");
    }
    expect(noteKind(oldNote().replace("chain: penny\n", "chain: penny\nformat: chain\n"))).toBe("chain");
  });
  it("a note of the new kind whose front matter a sync merge broke (a doubled key) is still the new kind, not an old one", () => {
    const broken = chainNote().replace("parser:", "chain: penny\nparser:");
    expect(noteKind(broken)).toBe("chain");
  });
});

describe("chainOfOldNote", () => {
  it("takes the chain line, else the chain the file name names", () => {
    expect(chainOfOldNote(oldNote(), "anything")).toBe("penny");
    expect(chainOfOldNote("---\nbetter-cooking: fetched-prices\nchain: aldi-nord\n---\n", "x")).toBe("aldi-nord");
    expect(chainOfOldNote("---\nbetter-cooking: fetched-prices\n---\n", "Penny Köln")).toBe("penny");
    expect(chainOfOldNote("---\nbetter-cooking: fetched-prices\n---\n", "Aldi Süd")).toBe("aldi-sued");
    expect(chainOfOldNote("---\nbetter-cooking: fetched-prices\n---\n", "Mein Laden")).toBeUndefined();
  });
  it("a broken front matter still gives the chain line", () => {
    const broken = oldNote().replace("parser:", "chain: penny\nparser:");
    expect(chainOfOldNote(broken, "x")).toBe("penny");
  });
});

describe("chainsWithOldNotes", () => {
  const old = (path: string, text = oldNote()) => ({ path, text });
  it("an old note blocks its chain; a note the chain's note lists as left does not", () => {
    const old1 = old("Preise/Penny Köln.md");
    expect([...chainsWithOldNotes([old1], {})]).toEqual(["penny"]);
    const left = chainNote("en", { migratedLeft: ["Preise/Penny Köln.md"] });
    expect([...chainsWithOldNotes([old1], { penny: left })]).toEqual([]);
    expect([...chainsWithOldNotes([old("Preise/Penny Ehrenfeld.md")], { penny: left })]).toEqual(["penny"]);
  });
  it("an old note at the chain's own path is old (no left list can be in it)", () => {
    const own = old("Preise/Penny.md");
    expect([...chainsWithOldNotes([own], { penny: own.text })]).toEqual(["penny"]);
  });
  it("a note whose chain cannot be told blocks nothing", () => {
    const odd = old("Preise/Mein Laden.md", "---\nbetter-cooking: fetched-prices\n---\n");
    expect([...chainsWithOldNotes([odd], {})]).toEqual([]);
  });
  it("reads the left paths whole, also with two of them and a path with a colon and a space", () => {
    const text = chainNote("en", {
      migratedLeft: ["Preise/A: b.md", "Preise/C.md"],
      unlisted: [
        { id: "1", day: "2026-12-01" },
        { id: "2", day: "2026-12-02" },
      ],
    });
    expect(leftPaths(text)).toEqual(["Preise/A: b.md", "Preise/C.md"]);
    expect(leftPaths(undefined)).toEqual([]);
    expect(baseOf("Preise/Penny Köln.md")).toBe("Penny Köln");
  });
});
