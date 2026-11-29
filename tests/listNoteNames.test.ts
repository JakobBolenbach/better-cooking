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

import { TFile } from "obsidian";
import { ListNotes } from "../src/listNotes";
import { DEFAULTS } from "../src/settings";

/** A vault on a case-insensitive file system (Windows, macOS): lookups are exact, `create` is not. */
function fakeVault(existing: Record<string, string>) {
  const texts = new Map<string, string>();
  const files = new Map<string, TFile>();
  const folders = new Set<string>();
  const key = (p: string) => p.normalize("NFC").toLowerCase();
  const parentOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf("/"), 0));
  const add = (p: string, text: string) => {
    if ([...files.keys()].some((k) => key(k) === key(p))) throw new Error("File already exists.");
    const f = new (TFile as unknown as new (p: string) => TFile)(p);
    files.set(p, f);
    texts.set(p, text);
    return f;
  };
  for (const [p, t] of Object.entries(existing)) {
    add(p, t);
    for (let i = p.indexOf("/"); i > 0; i = p.indexOf("/", i + 1)) folders.add(p.slice(0, i));
  }
  const folder = (dir: string): { name: string; children: unknown[] } => ({
    name: dir.split("/").pop()!,
    get children() {
      const subs = [...folders].filter((f) => parentOf(f) === dir && f !== dir).map(folder);
      return [...[...files.values()].filter((f) => parentOf(f.path) === dir), ...subs];
    },
  });
  const vault = {
    getAbstractFileByPath: (p: string) => files.get(p) ?? null,
    getFileByPath: (p: string) => files.get(p) ?? null,
    getFolderByPath: (p: string) => (folders.has(p) ? folder(p) : null),
    getRoot: () => folder(""),
    createFolder: async (p: string) => {
      if ([...folders].some((f) => key(f) === key(p))) throw new Error("Folder already exists.");
      folders.add(p);
    },
    create: async (p: string, text: string) => add(p, text),
    process: async (f: TFile, change: (t: string) => string) => {
      const text = change(texts.get(f.path) ?? "");
      texts.set(f.path, text);
      return text;
    },
    cachedRead: async (f: TFile) => texts.get(f.path) ?? "",
  };
  return { vault, texts, files, folders };
}

function listNotes(existing: Record<string, string>, own: { mealPlan?: string; shoppingList?: string } = {}) {
  const v = fakeVault(existing);
  const plugin = {
    app: { vault: v.vault },
    settings: { ...DEFAULTS, ...own },
    noteLang: () => "de" as const,
    save: async () => {},
  };
  return { ...v, notes: new ListNotes(plugin as never) };
}

const entry = "Recipes/Brot.md";

describe("list notes on case-insensitive file systems", () => {
  it("uses a plan whose folder differs in case instead of failing with File already exists", async () => {
    const { notes, texts, files } = listNotes(
      { "plan/wochenplan.md": "# Wochenplan\n" },
      { mealPlan: "Plan/Wochenplan.md" },
    );
    await notes.addToMealPlan(entry, "Brot", "2026-12-01");
    expect([...files.keys()]).toEqual(["plan/wochenplan.md"]);
    expect(texts.get("plan/wochenplan.md")).toContain("[[Brot");
  });

  it("uses a plan whose name differs only in Unicode form (NFD on disk, NFC in the setting)", async () => {
    const nfd = "Käseplan.md";
    const { notes, texts, files } = listNotes({ [nfd]: "# Plan\n" }, { mealPlan: "Käseplan.md" });
    await notes.addToMealPlan(entry, "Brot", "2026-12-01");
    expect([...files.keys()]).toEqual([nfd]);
    expect(texts.get(nfd)).toContain("[[Brot");
  });

  it("uses a shopping list in a folder of another spelling", async () => {
    const { notes, files, folders } = listNotes(
      { "küche/Liste.md": "# Einkaufsliste\n" },
      { shoppingList: "Küche/Liste.md" },
    );
    const r = await notes.editShoppingList({ kind: "add", text: "2 Zwiebeln" });
    expect(r?.changed).toBe(true);
    expect([...files.keys()]).toEqual(["küche/Liste.md"]);
    expect([...folders]).toEqual(["küche"]);
  });

  it("creates a missing plan in an existing folder of another spelling without a second folder", async () => {
    const { notes, files, folders } = listNotes({ "plan/Anderes.md": "" }, { mealPlan: "Plan/Wochenplan.md" });
    await notes.addToMealPlan(entry, "Brot", "2026-12-01");
    expect([...files.keys()].sort()).toEqual(["plan/Anderes.md", "plan/Wochenplan.md"]);
    expect([...folders]).toEqual(["plan"]);
  });

  it("overwrites a calendar file that exists in another spelling", async () => {
    const { notes, texts, files } = listNotes({ "Wochenplan.md": "# Wochenplan\n", "WOCHENPLAN.ics": "old" });
    await notes.exportMealPlan();
    expect([...files.keys()]).toEqual(["Wochenplan.md", "WOCHENPLAN.ics"]);
    expect(texts.get("WOCHENPLAN.ics")).not.toBe("old");
  });

  it("recognises a list note by its set path in any spelling", () => {
    const { notes } = listNotes({}, { mealPlan: "Käseplan.md" });
    expect(notes.isListNote("Käseplan.md")).toBe(true);
    expect(notes.isListNote("KÄSEPLAN.md")).toBe(true);
    expect(notes.isListNote("Recipes/Brot.md")).toBe(false);
  });

  it("keeps the file when the note language changes", () => {
    const { notes } = listNotes({ "Meal plan.md": "- x\n" });
    expect(notes.mealPlanPath()).toBe("Meal plan.md");
  });
});
