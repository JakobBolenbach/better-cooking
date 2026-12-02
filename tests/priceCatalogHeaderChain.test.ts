// The header of a note per chain (#327, ADR 0012 D1, D14, D15): `format: chain`, the next region, and the block lists `unlisted:` and
// `migrated-left:` (one key each, never repeated), read back whole.
import { describe, expect, it } from "vitest";
import { parseCatalog, type PriceCatalog } from "../src/priceCatalog";
import { frontMatter } from "../src/priceCatalogHeader";
import { formatCatalog } from "../src/priceCatalogWrite";

const base = (over: Partial<PriceCatalog["header"]> = {}): PriceCatalog => ({
  header: { chain: "penny", format: "chain", sources: [], misses: [], ...over },
  offers: [],
  regular: [],
});
const read = (text: string) => {
  const r = parseCatalog(text);
  if (!r.ok) throw new Error(`not readable: ${r.problem}`);
  return r.catalog.header;
};

describe("the header of a chain note", () => {
  it("writes `format: chain` right after the chain, and reads it", () => {
    const text = formatCatalog(base(), "Penny", "en");
    expect(text).toMatch(/chain: penny\nformat: chain\n/);
    expect(read(text).format).toBe("chain");
  });
  it("keeps the next region, the market and the region", () => {
    const h = read(
      formatCatalog(base({ market: "100001", region: "12A-03-45", nextRegion: "12A-04-45" }), "Penny", "en"),
    );
    expect(h).toMatchObject({ market: "100001", region: "12A-03-45", nextRegion: "12A-04-45" });
  });
  it("two unlisted markets and two left notes are read back whole, each list under one key (D14 test 3)", () => {
    const left = ["Preise/Penny Köln.md", 'Preise/Penny: Süd "x".md'];
    const unlisted = [
      { id: "555555", day: "2026-12-01" },
      { id: "444444", day: "2026-11-30" },
    ];
    const text = formatCatalog(base({ unlisted, migratedLeft: left }), "Penny", "en");
    expect(text.match(/^unlisted:$/gm)).toHaveLength(1);
    expect(text.match(/^migrated-left:$/gm)).toHaveLength(1);
    expect(text).toContain("  - 555555 2026-12-01\n  - 444444 2026-11-30\n");
    expect(text).toContain('  - "Preise/Penny Köln.md"\n  - "Preise/Penny: Süd \\"x\\".md"\n');
    expect(frontMatter(text.split("\n"))).not.toBeNull();
    const h = read(text);
    expect(h.unlisted).toEqual(unlisted);
    expect(h.migratedLeft).toEqual(left);
  });
  it("a repeated key makes the whole front matter unreadable, which is why each list is one key", () => {
    const text = formatCatalog(base({ unlisted: [{ id: "1", day: "2026-12-01" }] }), "Penny", "en");
    const doubled = text.replace(
      "unlisted:\n  - 1 2026-12-01\n",
      "unlisted:\n  - 1 2026-12-01\nunlisted:\n  - 2 2026-12-01\n",
    );
    expect(frontMatter(doubled.split("\n"))).toBeNull();
    expect(parseCatalog(doubled).ok).toBe(false);
  });
  it("refuses values that are not in their form: a format other than chain, a market id with a path, a left path that is no note", () => {
    const text = formatCatalog(base({ unlisted: [{ id: "1", day: "2026-12-01" }] }), "Penny", "en");
    expect(parseCatalog(text.replace("format: chain", "format: Kette")).ok).toBe(false);
    expect(parseCatalog(text.replace("  - 1 2026-12-01", "  - ../x 2026-12-01")).ok).toBe(false);
    expect(parseCatalog(text.replace("unlisted:\n  - 1 2026-12-01", "unlisted:\n  - 1 2026-13-45")).ok).toBe(false);
    const left = formatCatalog(base({ migratedLeft: ["Preise/A.md"] }), "Penny", "en");
    expect(parseCatalog(left.replace('"Preise/A.md"', '"../../Secret.txt"')).ok).toBe(false);
    expect(parseCatalog(left.replace('"Preise/A.md"', "Preise/A.md")).ok).toBe(false);
    expect(parseCatalog(left.replace('"Preise/A.md"', '"Preise/../A.md"')).ok).toBe(false);
  });
  it("writes nothing for an entry that would not read back, and at most 20 unlisted markets", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: String(1000 + i), day: "2026-12-01" }));
    const h = read(formatCatalog(base({ unlisted: [{ id: "bad id", day: "2026-12-01" }, ...many] }), "Penny", "en"));
    expect(h.unlisted).toHaveLength(20);
    expect(h.unlisted?.some((u) => u.id === "bad id")).toBe(false);
  });
  it("a note of the beta (no format line) is read as before", () => {
    const h = read(formatCatalog(base({ format: undefined }), "Penny Köln", "en"));
    expect(h.format).toBeUndefined();
  });
});
