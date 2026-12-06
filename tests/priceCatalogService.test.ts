// The fetched-prices notes in the vault (#238, ADR 0012 D1, #327): one note per chain, found by the chain's display name; reading them for the
// plan, writing one without ever overwriting another note or a note per store of the beta, and a store that is renamed or removed on the Stores
// page leaving the chain's note alone. A fake vault, self-written notes.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    basename: string;
    extension: string;
    stat = { mtime: 1 };
    parent: { path: string };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
      this.basename = this.name.slice(0, -this.extension.length - 1);
      this.parent = { path: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "" };
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

import { noteKind } from "../src/chainNotes";
import { chainOf } from "../src/chains";
import { parseCatalog, type PriceCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import { formatCatalog } from "../src/priceCatalogWrite";
import { StoresNotes } from "../src/storesService";
import { fakeVault } from "./vaultFake";

const ALDI = chainOf("aldi-nord")!;
const CAT: PriceCatalog = {
  header: {
    chain: "aldi-nord",
    format: "chain",
    week: { from: "2026-11-30", until: "2026-12-06" },
    sources: [],
    misses: [],
  },
  offers: [],
  regular: [
    {
      product: "Butter",
      brand: "",
      price: 1.99,
      amount: "250 g",
      unitPrice: "",
      seen: "2026-12-01",
      kind: "regular",
      id: "b",
      page: "",
    },
  ],
};
const BETA: PriceCatalog = { ...CAT, header: { ...CAT.header, format: undefined } };
const STORES = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Rewe\n- Place: Köln\n";

function setup(existing: Record<string, string>, lang: "de" | "en" = "en") {
  const v = fakeVault(existing);
  const app = { vault: v.vault };
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: app as never, noteLang: () => lang, lists });
  return { ...v, catalogs, app, lists };
}

describe("reading", () => {
  it("reads the note of every chain that has one, by the chain's display name, in either folder", async () => {
    const r = setup({
      "Stores.md": STORES,
      "Preise/Aldi Nord.md": "aldi text",
      "Prices/Aldi Süd.md": "sued text",
      "Preise/Other.md": "no chain of that name",
      "Preise/Penny Köln.md": "a note per store is no chain note",
    });
    expect(await r.catalogs.readTexts()).toEqual({ "aldi-nord": "aldi text", "aldi-sued": "sued text" });
  });
  it("is empty without a folder", async () => {
    const r = setup({ "Stores.md": STORES, "Secret.md": "secret" });
    expect(await r.catalogs.readTexts()).toEqual({});
  });
  it("takes the folder next to the Stores note, in either language", async () => {
    const r = setup({ "Stores.md": STORES, "Preise/Aldi Nord.md": "x" }, "en");
    expect(await r.catalogs.readTexts()).toEqual({ "aldi-nord": "x" });
    expect(r.catalogs.isCatalogPath("Preise/Rewe.md")).toBe(true);
    expect(r.catalogs.isCatalogPath("Prices/Rewe.md")).toBe(true);
    expect(r.catalogs.isCatalogPath("Prices/sub/x.png")).toBe(false);
    expect(r.catalogs.isCatalogPath("Recipes/Rewe.md")).toBe(false);
  });
  it("lists the notes per store of the beta (marker, no format line), whatever their names, and no other", async () => {
    const r = setup({
      "Stores.md": STORES,
      "Prices/Penny Köln.md": formatCatalog(BETA, "Penny Köln", "en"),
      "Prices/Aldi Nord.md": formatCatalog(CAT, "Aldi Nord", "en"),
      "Prices/mine.md": "# my note",
      "Preise/Lidl 1.md": formatCatalog(BETA, "Lidl 1", "de"),
    });
    expect((await r.catalogs.readOld()).map((o) => o.path).sort()).toEqual([
      "Preise/Lidl 1.md",
      "Prices/Penny Köln.md",
    ]);
  });
});

describe("writing", () => {
  it("creates the folder and the note in the note language, readable, named after the chain", async () => {
    const r = setup({ "Stores.md": STORES }, "de");
    expect(await r.catalogs.update(ALDI, () => CAT)).toBe("written");
    const text = r.texts.get("Preise/Aldi Nord.md");
    expect(text).toContain("## Angebote");
    expect(text).toContain("format: chain");
    expect(parseCatalog(text ?? "")).toEqual({ ok: true, catalog: CAT });
  });
  it("writes into the folder that exists and keeps the language of the note", async () => {
    const old = formatCatalog(CAT, "Aldi Nord", "de");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi Nord.md": old }, "en");
    await r.catalogs.update(ALDI, () => CAT);
    expect(r.texts.get("Prices/Aldi Nord.md")).toContain("## Angebote");
    expect(r.files.has("Preise/Aldi Nord.md")).toBe(false);
  });
  it("hands the text that is in the note to the builder, so a rewrite keeps what it must", async () => {
    const before = formatCatalog(CAT, "Aldi Nord", "en");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi Nord.md": before });
    const seen = vi.fn(() => CAT);
    await r.catalogs.update(ALDI, seen);
    expect(seen).toHaveBeenCalledWith(before);
  });
  it("never overwrites a note that is not its own (a hand-made note called like the chain)", async () => {
    const mine = "# My own notes about Aldi\n\n- cheap on Tuesdays\n";
    const r = setup({ "Stores.md": STORES, "Prices/Aldi Nord.md": mine });
    const build = vi.fn(() => CAT);
    expect(await r.catalogs.update(ALDI, build)).toBe("foreign");
    expect(r.texts.get("Prices/Aldi Nord.md")).toBe(mine);
    expect(build).not.toHaveBeenCalled();
  });
  it("never writes over a note per store of the beta at the chain's path before the migration (marker, no format line)", async () => {
    const beta = formatCatalog(BETA, "Aldi Nord", "en");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi Nord.md": beta });
    const build = vi.fn(() => CAT);
    expect(await r.catalogs.update(ALDI, build)).toBe("old");
    expect(r.texts.get("Prices/Aldi Nord.md")).toBe(beta);
    expect(build).not.toHaveBeenCalled();
  });
  it("rewrites a damaged note of its own", async () => {
    const damaged = formatCatalog(CAT, "Aldi Nord", "en").replace("regular: 1", "regular: 7");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi Nord.md": damaged });
    expect(await r.catalogs.update(ALDI, () => CAT)).toBe("written");
    expect(parseCatalog(r.texts.get("Prices/Aldi Nord.md") ?? "").ok).toBe(true);
  });
  it("a German note says `format: chain` too, and is read as the new kind", async () => {
    const r = setup({ "Stores.md": STORES }, "de");
    await r.catalogs.update(ALDI, () => CAT);
    expect(r.texts.get("Preise/Aldi Nord.md")).toMatch(/^format: chain$/m);
    expect(r.texts.get("Preise/Aldi Nord.md")).not.toMatch(/Format|Kette:/);
  });
});

describe("a store renamed or removed on the Stores page leaves the chain's note alone", () => {
  function withStores(texts: Record<string, string>) {
    const r = setup({ "Stores.md": STORES, ...texts });
    const stores = new StoresNotes({ app: r.app as never, noteLang: () => "en", lists: r.lists, pin: () => undefined });
    return { ...r, stores };
  }
  it("a rename keeps the note and its name", async () => {
    const note = formatCatalog(CAT, "Aldi Nord", "en");
    const r = withStores({ "Prices/Aldi Nord.md": note });
    const done = await r.stores.edit({ kind: "saveStore", name: "Aldi Nord Mitte", was: "Aldi" });
    expect(done?.reason).toBe("written");
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Aldi Nord.md"]);
    expect(r.texts.get("Prices/Aldi Nord.md")).toBe(note);
    expect(r.texts.get("Stores.md")).not.toContain("- Prices:");
  });
  it("removing a store does not trash the chain's note", async () => {
    const r = withStores({ "Prices/Aldi Nord.md": formatCatalog(CAT, "Aldi Nord", "en") });
    await r.stores.edit({ kind: "removeStore", name: "Aldi" });
    expect(r.texts.has("Prices/Aldi Nord.md")).toBe(true);
    expect(r.texts.get("Stores.md")).not.toContain("Aldi");
  });
  it("writes a product choice through the same path", async () => {
    const r = withStores({});
    const done = await r.stores.edit({
      kind: "choice",
      edit: { kind: "set", item: "Zwiebeln", store: "Aldi", product: "Gemüsezwiebeln [[x]] | y", choice: "no" },
    });
    expect(done?.reason).toBe("written");
    const text = r.texts.get("Stores.md") ?? "";
    expect(text).toContain("## Product choices");
    expect(text).toContain("| Zwiebeln | Aldi |");
    expect(text).not.toContain("[[x]]");
    expect(text).toContain("## Aldi\n- Chain: aldi-nord");
  });
});

describe("remembering the region of a market (Find stores)", () => {
  const make = (files: Record<string, string> = {}) => {
    const v = fakeVault({ "Stores.md": "# Stores\n", ...files });
    const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
    return { ...v, catalogs: new PriceCatalogs({ app: { vault: v.vault } as never, noteLang: () => "en", lists }) };
  };
  const lidl = chainOf("lidl")!;
  const regionsOf = (text: string | undefined) => {
    const p = parseCatalog(text ?? "");
    return p.ok ? p.catalog.header.regions : undefined;
  };
  it("writes a note of the chain with the region when there is none, and adds to the list of one that is there", async () => {
    const r = make();
    await r.catalogs.rememberRegion(lidl, { id: "DE90001", region: "901" });
    expect(regionsOf(r.texts.get("Prices/Lidl.md"))).toEqual([{ id: "DE90001", region: "901" }]);
    expect(noteKind(r.texts.get("Prices/Lidl.md"))).toBe("chain");
    await r.catalogs.rememberRegion(lidl, { id: "DE90002", region: "902", nextRegion: "903" });
    await r.catalogs.rememberRegion(lidl, { id: "DE90001", region: "905" });
    expect(regionsOf(r.texts.get("Prices/Lidl.md"))).toEqual([
      { id: "DE90002", region: "902", nextRegion: "903" },
      { id: "DE90001", region: "905" },
    ]);
  });
  it("does not create the note of a chain that was never fetched when it remembers the regions of a search (#402)", async () => {
    const r = make();
    const done = await r.catalogs.rememberRegions(lidl, [{ id: "DE90001", region: "901" }]);
    expect(done).toBe("written");
    expect(r.texts.has("Prices/Lidl.md")).toBe(false);
  });
  it("writes the regions of a search into the note that is there, and keeps its rows", async () => {
    const r = make({ "Prices/Aldi Nord.md": formatCatalog(CAT, "Aldi Nord", "en") });
    await r.catalogs.rememberRegions(ALDI, [{ id: "X1", region: "1" }]);
    const p = parseCatalog(r.texts.get("Prices/Aldi Nord.md") ?? "");
    expect(p.ok && p.catalog.regular).toHaveLength(1);
    expect(regionsOf(r.texts.get("Prices/Aldi Nord.md"))).toEqual([{ id: "X1", region: "1" }]);
  });
  it("writes the regions of several markets in one write", async () => {
    const r = make({
      "Prices/Lidl.md": formatCatalog(
        { header: { chain: "lidl", format: "chain", sources: [], misses: [] }, offers: [], regular: [] },
        "Lidl",
        "en",
      ),
    });
    await r.catalogs.rememberRegions(lidl, [
      { id: "DE90001", region: "901" },
      { id: "DE90002", region: "902" },
    ]);
    expect(regionsOf(r.texts.get("Prices/Lidl.md"))).toEqual([
      { id: "DE90001", region: "901" },
      { id: "DE90002", region: "902" },
    ]);
  });
  it("keeps the rows of the note and writes nothing when the entry is there already", async () => {
    const r = make({ "Prices/Aldi Nord.md": formatCatalog(CAT, "Aldi Nord", "en") });
    const before = r.texts.get("Prices/Aldi Nord.md");
    await r.catalogs.rememberRegion(ALDI, { id: "X1", region: "1" });
    const p = parseCatalog(r.texts.get("Prices/Aldi Nord.md") ?? "");
    expect(p.ok && p.catalog.regular).toHaveLength(1);
    const once = r.texts.get("Prices/Aldi Nord.md");
    await r.catalogs.rememberRegion(ALDI, { id: "X1", region: "1" });
    expect(r.texts.get("Prices/Aldi Nord.md")).toBe(once);
    expect(once).not.toBe(before);
  });
  it("leaves a note that is not ours, a note per store of the beta and a damaged note as they are", async () => {
    const own = "my own notes\n";
    const beta = formatCatalog(BETA, "Aldi Nord", "en");
    const damaged = formatCatalog(CAT, "Aldi Nord", "en").replace("regular: 1", "regular: 7");
    for (const text of [own, beta, damaged]) {
      const r = make({ "Prices/Aldi Nord.md": text });
      const done = await r.catalogs.rememberRegion(ALDI, { id: "X1", region: "1" });
      expect(done).not.toBe("written");
      expect(r.texts.get("Prices/Aldi Nord.md")).toBe(text);
    }
  });
});
