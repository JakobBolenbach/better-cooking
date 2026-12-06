import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    extension: string;
    stat = { mtime: 1 };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

import { ListNotes } from "../src/listNotes";
import { DEFAULTS } from "../src/settings";
import { StoresNotes } from "../src/storesService";
import { fakeVault } from "./vaultFake";

interface Setup {
  own?: string;
  list?: string;
  lang?: "de" | "en";
  /** Frontmatter by path (a recipe has a type field). */
  fm?: Record<string, Record<string, string>>;
}

function service(existing: Record<string, string>, o: Setup = {}) {
  const v = fakeVault(existing);
  const save = vi.fn(async (c: object) => void Object.assign(plugin.settings, c));
  const plugin = {
    app: {
      vault: v.vault,
      metadataCache: {
        getFileCache: (f: { path: string }) => ({ frontmatter: o.fm?.[f.path] }),
        getFirstLinkpathDest: (t: string) => {
          const path = [...v.texts.keys()].find((k) => k === `${t}.md` || k.endsWith(`/${t}.md`));
          return path ? { path } : null;
        },
      },
    },
    settings: { ...DEFAULTS, storesNote: o.own ?? "", shoppingList: o.list ?? "" },
    noteLang: () => o.lang ?? "en",
    noteFormat: () => ({ fields: { type: "typ" } }),
    save,
  };
  const lists = new ListNotes(plugin as never);
  return {
    ...v,
    lists,
    plugin,
    save,
    s: new StoresNotes({
      app: plugin.app as never,
      noteLang: plugin.noteLang,
      lists,
      pin: (storesNote) => save({ storesNote }),
    }),
  };
}

describe("path of the Stores note", () => {
  it("is the default of the note language next to the shopping list", () => {
    expect(service({}).lists.storesPath()).toBe("Stores.md");
    const k = service({ "Küche/Einkaufsliste.md": "- [ ] x" }, { lang: "de", list: "Küche/Einkaufsliste.md" });
    expect(k.lists.storesPath()).toBe("Küche/Läden.md");
  });
  it("takes an existing default note of either language, next to the shopping list", () => {
    expect(service({ "Läden.md": "# x" }).lists.storesPath()).toBe("Läden.md");
    expect(service({ "Küche/Stores.md": "" }, { list: "Küche/Liste.md" }).lists.storesPath()).toBe("Küche/Stores.md");
  });
  it("prefers the note of the language among notes next to the list in a folder", () => {
    const e = { "K/Stores.md": "", "K/Läden.md": "" };
    expect(service(e, { list: "K/Liste.md", lang: "de" }).lists.storesPath()).toBe("K/Läden.md");
    expect(service(e, { list: "K/Liste.md", lang: "en" }).lists.storesPath()).toBe("K/Stores.md");
  });
  it("takes the path of the setting, with .md added", () => {
    expect(service({}, { own: "Shops/Preise" }).lists.storesPath()).toBe("Shops/Preise.md");
  });
  it("ignores a setting that is the shopping list or the meal plan", () => {
    expect(service({}, { own: "Einkaufsliste.md", list: "Einkaufsliste.md" }).lists.storesPath()).toBe("Stores.md");
  });
  it("does not adopt a default-named note that is a recipe, and never takes its name", async () => {
    const r = service({ "Stores.md": "# Stores\n\nMy recipe\n" }, { fm: { "Stores.md": { typ: "rezept" } } });
    expect(r.lists.storesPath()).not.toBe("Stores.md");
    expect(r.lists.storesPath()).toBe("Läden.md");
    expect(r.lists.peek("storesNote")).toBe("Läden.md");
    expect(r.lists.isListNote("Stores.md")).toBe(false);
    await r.s.edit({ kind: "saveStore", name: "Lidl" });
    expect(r.texts.get("Stores.md")).toBe("# Stores\n\nMy recipe\n");
    expect(r.texts.get("Läden.md")).toContain("## Lidl");
  });
  it("takes a free name when both default names are held by recipes", () => {
    const fm = { "Stores.md": { type: "recipe" }, "Läden.md": { typ: "rezept" } };
    const r = service({ "Stores.md": "", "Läden.md": "" }, { fm });
    expect(r.lists.storesPath()).toBe("Stores 2.md");
    expect(r.lists.isListNote("Läden.md")).toBe(false);
  });
  it("stores a free name with the first write, so the next edit and isListNote find it", async () => {
    const fm = { "Stores.md": { type: "recipe" }, "Läden.md": { typ: "rezept" } };
    const r = service({ "Stores.md": "r1\n", "Läden.md": "r2\n" }, { fm });
    await r.s.edit({ kind: "saveStore", name: "Lidl" });
    expect(r.save).toHaveBeenCalledWith({ storesNote: "Stores 2.md" });
    expect(r.texts.get("Stores 2.md")).toContain("## Lidl");
    await r.s.edit({ kind: "saveStore", name: "Aldi" });
    expect(r.texts.get("Stores 2.md")).toContain("## Aldi");
    expect([...r.texts.keys()].sort()).toEqual(["Läden.md", "Stores 2.md", "Stores.md"]);
    expect(r.lists.isListNote("Stores 2.md")).toBe(true);
    expect(r.save).toHaveBeenCalledTimes(1);
  });
  it("pins nothing for a default name, also the other language's", async () => {
    const r = service({ "Stores.md": "r\n" }, { fm: { "Stores.md": { typ: "rezept" } } });
    await r.s.edit({ kind: "saveStore", name: "Lidl" });
    expect(r.save).not.toHaveBeenCalled();
    expect(r.texts.get("Läden.md")).toContain("## Lidl");
  });
  it("takes the other note when one of two is a recipe", () => {
    const both = service({ "Stores.md": "# Stores", "Läden.md": "" }, { fm: { "Stores.md": { type: "recipe" } } });
    expect(both.lists.storesPath()).toBe("Läden.md");
  });
  it("peek gives what choice gives, after the notes are counted and when the frontmatter arrives late", async () => {
    const t = (n: number) => `## A\n${"- Place: x\n".repeat(n)}`;
    const r = service({ "Stores.md": t(1), "Läden.md": `${t(1)}\n## B\n- Place: y\n` });
    r.lists.peek("storesNote");
    await r.lists.settle();
    expect(r.lists.peek("storesNote")).toBe(r.lists.choice("storesNote").path);
    const fm: Record<string, Record<string, string>> = {};
    const late = service({ "Stores.md": "# Stores" }, { fm });
    expect(late.lists.peek("storesNote")).toBe("Stores.md");
    fm["Stores.md"] = { typ: "rezept" };
    late.lists.metadataChanged("Stores.md");
    expect(late.lists.peek("storesNote")).toBe("Läden.md");
  });
  it("reports two Stores notes with content as a conflict, like the lists", async () => {
    const t = (n: number) => `## A\n${"- Place: x\n".repeat(n)}`;
    const r = service({ "Stores.md": t(1), "Läden.md": `${t(1)}\n## B\n- Place: y\n` });
    await r.lists.settle();
    const c = r.lists.choice("storesNote");
    expect(c.path).toBe("Läden.md");
    expect(c.conflict?.map((f) => f.path)).toEqual(["Läden.md", "Stores.md"]);
  });
});

describe("is the Stores note", () => {
  it("answers for a note by its name without looking at the vault", () => {
    const names = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`Note ${i}.md`, ""]));
    const r = service(names);
    const root = vi.spyOn(r.vault, "getRoot");
    const lookups = vi.spyOn(r.vault, "getAbstractFileByPath");
    for (let i = 0; i < 2000; i++) expect(r.lists.isListNote(`Note ${i}.md`)).toBe(false);
    expect(root).not.toHaveBeenCalled();
    expect(lookups).not.toHaveBeenCalled();
  });
  it("is true for the note in use, resolved once until a note comes or goes", () => {
    const r = service({ "Läden.md": "" });
    const root = vi.spyOn(r.vault, "getRoot");
    expect(r.lists.isListNote("Läden.md")).toBe(true);
    const first = root.mock.calls.length;
    expect(r.lists.isListNote("Läden.md")).toBe(true);
    expect(root.mock.calls.length).toBe(first);
    r.lists.forget();
    r.lists.isListNote("Läden.md");
    expect(root.mock.calls.length).toBeGreaterThan(first);
  });
  it("is true for the path of the setting, in any letter case", () => {
    expect(service({}, { own: "Shops/Preise.md" }).lists.isListNote("shops/preise.md")).toBe(true);
  });
});

describe("the shopping list moves", () => {
  it("pins the Stores note that was found next to it, in the same save", () => {
    const r = service({ "K/Stores.md": "## A\n" }, { list: "K/Liste.md" });
    expect(r.lists.pinBeside({ shoppingList: "Other/Liste.md" })).toEqual({
      shoppingList: "Other/Liste.md",
      storesNote: "K/Stores.md",
    });
  });
  it("pins only when the list goes to another folder", () => {
    const r = service({ "K/Stores.md": "## A\n" }, { list: "K/Liste.md" });
    expect(r.lists.pinBeside({ shoppingList: "K/Renamed.md" })).toEqual({ shoppingList: "K/Renamed.md" });
  });
  it("pins nothing for a set path, without a note, or when the save is about something else", () => {
    expect(
      service({ "K/Stores.md": "" }, { list: "K/L.md", own: "S.md" }).lists.pinBeside({ shoppingList: "X.md" }),
    ).toEqual({ shoppingList: "X.md" });
    expect(service({}, { list: "K/L.md" }).lists.pinBeside({ shoppingList: "X.md" })).toEqual({ shoppingList: "X.md" });
    expect(service({ "K/Stores.md": "" }, { list: "K/L.md" }).lists.pinBeside({ mealPlan: "Y.md" })).toEqual({
      mealPlan: "Y.md",
    });
  });
});

describe("a rename of the Stores note", () => {
  it("is followed when the path was set", () => {
    const r = service({}, { own: "Shops.md" });
    r.lists.follow("Shops.md", "Läden/Shops.md");
    expect(r.save).toHaveBeenCalledWith({ storesNote: "Läden/Shops.md" });
  });
});

describe("StoresNotes edit", () => {
  it("creates the note with its title on the first change that writes", async () => {
    const { s, texts } = service({});
    const r = await s.edit({ kind: "saveStore", name: "Lidl", km: { from: undefined, to: 2 } });
    expect(r).toEqual({ text: "# Stores\n\n## Lidl\n- Distance: 2 km\n", reason: "written" });
    expect(texts.get("Stores.md")).toBe(r?.text);
  });
  it("creates no note for a change that does nothing", async () => {
    const { s, texts } = service({});
    expect(await s.edit({ kind: "removeStore", name: "Lidl" })).toEqual({ text: "", reason: "notFound" });
    expect(texts.has("Stores.md")).toBe(false);
  });
  it("changes only its lines of an existing note and says clash for a note that moved on", async () => {
    const note = "# Stores\n\nMy text\n\n## Lidl\n- Tip: x\n";
    const { s, texts } = service({ "Stores.md": note });
    const r = await s.edit({ kind: "saveStore", name: "Lidl", was: "Lidl", place: { from: "", to: "Berlin" } });
    expect(r?.reason).toBe("written");
    expect(texts.get("Stores.md")).toBe("# Stores\n\nMy text\n\n## Lidl\n- Place: Berlin\n- Tip: x\n");
    const stale = await s.edit({ kind: "saveStore", name: "Lidl", was: "Lidl", place: { from: "", to: "Köln" } });
    expect(stale?.reason).toBe("clash");
    expect(texts.get("Stores.md")).toContain("- Place: Berlin");
    expect(await s.read()).toContain("My text");
  });
  it("writes in the language of the note, the device's for a new note", async () => {
    const { s, texts } = service({}, { lang: "de" });
    await s.edit({ kind: "saveStore", name: "Aldi", place: { from: "", to: "Hamburg" } });
    expect(texts.get("Läden.md")).toBe("# Läden\n\n## Aldi\n- Ort: Hamburg\n");
    const en = service({ "Stores.md": "## A\n- Place: x\n" }, { lang: "de" });
    await en.s.edit({ kind: "saveStore", name: "A", was: "A", km: { from: undefined, to: 1 } });
    expect(en.texts.get("Stores.md")).toBe("## A\n- Place: x\n- Distance: 1 km\n");
  });
  it("opening never overwrites existing text", async () => {
    const r = service({ "Stores.md": "mine\n" });
    (r.vault as unknown as { workspace?: unknown }).workspace = undefined;
    const app = { ...(r.plugin.app as object), workspace: { getLeaf: () => ({ openFile: async () => {} }) } };
    const s = new StoresNotes({ app: app as never, noteLang: () => "en", lists: r.lists, pin: () => undefined });
    await s.open();
    expect(r.texts.get("Stores.md")).toBe("mine\n");
  });
});

describe("changeNote", () => {
  it("keeps the text of an existing note and creates a missing one from the title", async () => {
    const r = service({ "Mine.md": "mine\n" });
    const { changeNote } = await import("../src/vaultNames");
    await changeNote(r.vault as never, "Mine.md", (t) => t || "# Title\n");
    await changeNote(r.vault as never, "New.md", (t) => t || "# Title\n");
    expect(r.texts.get("Mine.md")).toBe("mine\n");
    expect(r.texts.get("New.md")).toBe("# Title\n");
  });
});

describe("the link of a receipt row (ADR 0014, part 5)", () => {
  const fields = {
    store: "Lidl",
    item: "Milch",
    brand: "",
    price: "1,09",
    amount: "1 l",
    from: "",
    until: "",
    seen: "2026-12-04",
    source: "receipt",
    appOnly: false,
  };
  it("writes the link only to a note that exists, as Obsidian resolves it", async () => {
    const r = service({ "Bons/2026-12-04 REWE a1b2c3.md": "---\nbetter-cooking: receipt\n---\n" });
    await r.s.edit({ kind: "addPrice", fields: { ...fields, note: "2026-12-04 REWE a1b2c3" } });
    await r.s.edit({ kind: "addPrice", fields: { ...fields, item: "Quark", note: "gone" } });
    const text = r.texts.get("Stores.md")!;
    expect(text).toContain("| receipt [[2026-12-04 REWE a1b2c3]] |");
    expect(text).toContain("| Quark |");
    expect(text).not.toContain("gone");
  });
});
