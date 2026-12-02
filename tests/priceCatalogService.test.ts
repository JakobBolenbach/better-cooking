// The fetched-prices notes in the vault (#238, ADR 0012): reading them for the plan, writing one without ever overwriting another note,
// and following a store that is renamed or removed on the Stores page. A fake vault, self-written notes.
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

import type { TFile } from "obsidian";
import { parseCatalog, type PriceCatalog } from "../src/priceCatalog";
import { PriceCatalogs } from "../src/priceCatalogService";
import { formatCatalog } from "../src/priceCatalogWrite";
import { StoresNotes } from "../src/storesService";
import { fakeVault } from "./vaultFake";

const CAT: PriceCatalog = {
  header: { chain: "aldi-nord", week: { from: "2026-11-30", until: "2026-12-06" }, sources: [], misses: [] },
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
const STORES = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Rewe\n- Place: Köln\n";

function setup(existing: Record<string, string>, lang: "de" | "en" = "en") {
  const v = fakeVault(existing);
  const trashed: string[] = [];
  const renamed: [string, string][] = [];
  const app = {
    vault: v.vault,
    fileManager: {
      trashFile: async (f: TFile) => void trashed.push(f.path),
      renameFile: async (f: TFile, to: string) => {
        renamed.push([f.path, to]);
        v.texts.set(to, v.texts.get(f.path) ?? "");
        v.texts.delete(f.path);
        v.files.delete(f.path);
        v.files.set(to, new (f.constructor as new (p: string) => TFile)(to));
      },
    },
  };
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({ app: app as never, noteLang: () => lang, lists });
  return { ...v, catalogs, trashed, renamed, app, lists };
}

describe("reading", () => {
  it("reads the note of every store that has one, by the store's name or its link", async () => {
    const r = setup({
      "Stores.md": STORES.replace("- Chain: aldi-nord", "- Chain: aldi-nord\n- Prices: [[Preise/Aldi Nord geholt]]"),
      "Preise/Aldi Nord geholt.md": "aldi text",
      "Prices/Rewe.md": "rewe text",
      "Preise/Other.md": "no store of that name",
    });
    expect(
      await r.catalogs.readTexts(
        STORES.replace("- Chain: aldi-nord", "- Chain: aldi-nord\n- Prices: [[Preise/Aldi Nord geholt]]"),
      ),
    ).toEqual({
      aldi: "aldi text",
      rewe: "rewe text",
    });
  });
  it("is empty without a folder, and a link cannot leave the folder", async () => {
    const r = setup({ "Stores.md": STORES, "Secret.md": "secret" });
    expect(await r.catalogs.readTexts(STORES)).toEqual({});
    const linked = STORES.replace("- Chain: aldi-nord", "- Prices: [[../Secret]]");
    expect(await r.catalogs.readTexts(linked)).toEqual({});
  });
  it("takes the folder next to the Stores note, in either language", async () => {
    const r = setup({ "Stores.md": STORES, "Preise/Rewe.md": "x" }, "en");
    expect(await r.catalogs.readTexts(STORES)).toEqual({ rewe: "x" });
    expect(r.catalogs.isCatalogPath("Preise/Rewe.md")).toBe(true);
    expect(r.catalogs.isCatalogPath("Prices/Rewe.md")).toBe(true);
    expect(r.catalogs.isCatalogPath("Prices/sub/x.png")).toBe(false);
    expect(r.catalogs.isCatalogPath("Recipes/Rewe.md")).toBe(false);
  });
});

describe("writing", () => {
  it("creates the folder and the note in the note language, readable", async () => {
    const r = setup({ "Stores.md": STORES }, "de");
    expect(await r.catalogs.update(STORES, "aldi", () => CAT)).toBe("written");
    const text = r.texts.get("Preise/Aldi.md");
    expect(text).toContain("## Angebote");
    expect(parseCatalog(text ?? "")).toEqual({ ok: true, catalog: CAT });
  });
  it("writes into the folder that exists and keeps the language of the note", async () => {
    const old = formatCatalog(CAT, "Aldi", "de");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi.md": old }, "en");
    await r.catalogs.update(STORES, "aldi", () => CAT);
    expect(r.texts.get("Prices/Aldi.md")).toContain("## Angebote");
    expect(r.files.has("Preise/Aldi.md")).toBe(false);
  });
  it("hands the text that is in the note to the builder, so a rewrite keeps what it must", async () => {
    const before = formatCatalog(CAT, "Aldi", "en");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi.md": before });
    const seen = vi.fn(() => CAT);
    await r.catalogs.update(STORES, "aldi", seen);
    expect(seen).toHaveBeenCalledWith(before);
  });
  it("never overwrites a note that is not its own", async () => {
    const mine = "# My own notes about Aldi\n\n- cheap on Tuesdays\n";
    const r = setup({ "Stores.md": STORES, "Prices/Aldi.md": mine });
    const build = vi.fn(() => CAT);
    expect(await r.catalogs.update(STORES, "aldi", build)).toBe("foreign");
    expect(r.texts.get("Prices/Aldi.md")).toBe(mine);
    expect(build).not.toHaveBeenCalled();
  });
  it("rewrites a damaged note of its own", async () => {
    const damaged = formatCatalog(CAT, "Aldi", "en").replace("regular: 1", "regular: 7");
    const r = setup({ "Stores.md": STORES, "Prices/Aldi.md": damaged });
    expect(await r.catalogs.update(STORES, "aldi", () => CAT)).toBe("written");
    expect(parseCatalog(r.texts.get("Prices/Aldi.md") ?? "").ok).toBe(true);
  });
  it("fails for a store that is not in the Stores note", async () => {
    const r = setup({ "Stores.md": STORES });
    expect(await r.catalogs.update(STORES, "lidl", () => CAT)).toBe("failed");
    expect(r.files.has("Preise/Lidl.md")).toBe(false);
  });
});

describe("a store renamed or removed on the Stores page", () => {
  function withStores(texts: Record<string, string>) {
    const r = setup({
      "Stores.md": STORES.replace("- Chain: aldi-nord", "- Chain: aldi-nord\n- Prices: [[Prices/Aldi]]"),
      ...texts,
    });
    const stores = new StoresNotes({
      app: r.app as never,
      noteLang: () => "en",
      lists: r.lists,
      pin: () => undefined,
      catalogs: r.catalogs,
    });
    return { ...r, stores };
  }
  it("renames the note, and the Prices line follows", async () => {
    const note = formatCatalog(CAT, "Aldi", "en");
    const r = withStores({ "Prices/Aldi.md": note });
    const done = await r.stores.edit({ kind: "saveStore", name: "Aldi Nord Mitte", was: "Aldi" });
    expect(done?.reason).toBe("written");
    expect(r.renamed).toEqual([["Prices/Aldi.md", "Prices/Aldi Nord Mitte.md"]]);
    expect(r.texts.get("Prices/Aldi Nord Mitte.md")).toBe(note);
    expect(r.texts.get("Stores.md")).toContain("- Prices: [[Prices/Aldi Nord Mitte]]");
  });
  it("does not rename when the new name is taken by another note", async () => {
    const r = withStores({
      "Prices/Aldi.md": formatCatalog(CAT, "Aldi", "en"),
      "Prices/Lidl.md": "not a store of ours",
    });
    await r.stores.edit({ kind: "saveStore", name: "Lidl", was: "Aldi" });
    expect(r.renamed).toEqual([]);
    expect(r.texts.get("Prices/Lidl.md")).toBe("not a store of ours");
    // The link goes back to the note that stays, so the store keeps its prices.
    expect(r.texts.get("Stores.md")).toContain("## Lidl\n- Chain: aldi-nord\n- Prices: [[Prices/Aldi]]");
    const read = await r.catalogs.readTexts(r.texts.get("Stores.md") ?? "");
    expect(read.lidl).toBe(r.texts.get("Prices/Aldi.md"));
  });
  it("puts a changed link back when the rename fails", async () => {
    const r = withStores({ "Prices/Aldi.md": formatCatalog(CAT, "Aldi", "en") });
    (r.app.fileManager as { renameFile: unknown }).renameFile = async () => {
      throw new Error("denied");
    };
    await r.stores.edit({ kind: "saveStore", name: "Aldi Mitte", was: "Aldi" });
    expect(r.texts.get("Stores.md")).toContain("- Prices: [[Prices/Aldi]]");
    expect(r.texts.get("Stores.md")).not.toContain("Aldi Mitte]]");
  });
  it("finds a note by the store's name when the link points at nothing, and writes into it", async () => {
    const note = formatCatalog(CAT, "Aldi", "en");
    const r = setup({
      "Stores.md": STORES.replace("- Chain: aldi-nord", "- Chain: aldi-nord\n- Prices: [[Prices/Gone]]"),
      "Prices/Aldi.md": note,
    });
    expect((await r.catalogs.readTexts(r.texts.get("Stores.md") ?? "")).aldi).toBe(note);
    const done = await r.catalogs.update(r.texts.get("Stores.md") ?? "", "aldi", () => CAT);
    expect(done).toBe("written");
    expect([...r.texts.keys()].filter((k) => k.startsWith("Prices/"))).toEqual(["Prices/Aldi.md"]);
  });
  it("renames nothing for a change of the place, or a store without a note", async () => {
    const r = withStores({ "Prices/Aldi.md": formatCatalog(CAT, "Aldi", "en") });
    await r.stores.edit({ kind: "saveStore", name: "Aldi", was: "Aldi", place: { from: "", to: "Köln" } });
    await r.stores.edit({ kind: "saveStore", name: "Rewe Süd", was: "Rewe" });
    expect(r.renamed).toEqual([]);
  });
  it("trashes the note of a removed store, with the Stores note's lines of it", async () => {
    const r = withStores({
      "Prices/Aldi.md": formatCatalog(CAT, "Aldi", "en"),
      "Prices/Rewe.md": formatCatalog(CAT, "Rewe", "en"),
    });
    await r.stores.edit({ kind: "removeStore", name: "Aldi" });
    expect(r.trashed).toEqual(["Prices/Aldi.md"]);
    expect(r.texts.get("Stores.md")).not.toContain("Aldi");
  });
  it("never trashes a note that is not its own", async () => {
    const r = withStores({ "Prices/Aldi.md": "# my own note" });
    await r.stores.edit({ kind: "removeStore", name: "Aldi" });
    expect(r.trashed).toEqual([]);
  });
  it("never renames a note that is not its own, and the link stays", async () => {
    const mine = "# My own notes about Aldi\n";
    const r = withStores({ "Prices/Aldi.md": mine });
    await r.stores.edit({ kind: "saveStore", name: "Aldi Nord Mitte", was: "Aldi" });
    expect(r.renamed).toEqual([]);
    expect(r.texts.get("Prices/Aldi.md")).toBe(mine);
    // The store does not take the user's note for its prices.
    const read = await r.catalogs.readTexts(r.texts.get("Stores.md") ?? "");
    expect(Object.values(read).filter(Boolean)).toEqual([]);
  });
  it("does nothing for a change of case only (the same note, no 'name taken', no new link line)", async () => {
    const r = setup({ "Stores.md": STORES, "Prices/Aldi.md": formatCatalog(CAT, "Aldi", "en") });
    const stores = new StoresNotes({
      app: r.app as never,
      noteLang: () => "en",
      lists: r.lists,
      pin: () => undefined,
      catalogs: r.catalogs,
    });
    await stores.edit({ kind: "saveStore", name: "ALDI", was: "Aldi" });
    expect(r.renamed).toEqual([]);
    expect(r.texts.get("Stores.md")).not.toContain("- Prices:");
  });
  it("looks for a store name with a slash under its base name only", async () => {
    const note = formatCatalog(CAT, "Aldi", "en");
    const r = setup({ "Stores.md": "# Stores\n\n## Aldi/Nord\n- Chain: aldi-nord\n", "Prices/Aldi Nord.md": note });
    const read = await r.catalogs.readTexts(r.texts.get("Stores.md") ?? "");
    expect(Object.values(read)).toEqual([note]);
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
