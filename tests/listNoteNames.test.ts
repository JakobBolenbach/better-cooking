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
import { fakeVault } from "./vaultFake";

function listNotes(
  existing: Record<string, string>,
  own: { mealPlan?: string; shoppingList?: string } = {},
  race?: string[],
) {
  const v = fakeVault(existing, { race });
  const save = vi.fn(async () => {});
  const plugin = {
    app: { vault: v.vault },
    settings: { ...DEFAULTS, ...own },
    noteLang: () => "de" as const,
    save,
  };
  return { ...v, save, notes: new ListNotes(plugin as never) };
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

  it("overwrites a calendar file that exists in another spelling, next to a plan in a folder", async () => {
    const { notes, texts, files } = listNotes(
      { "plan/Wochenplan.md": "# Wochenplan\n", "plan/WOCHENPLAN.ics": "old" },
      { mealPlan: "Plan/Wochenplan.md" },
    );
    await notes.exportMealPlan();
    expect([...files.keys()].sort()).toEqual(["plan/WOCHENPLAN.ics", "plan/Wochenplan.md"]);
    expect(texts.get("plan/WOCHENPLAN.ics")).toContain("BEGIN:VCALENDAR");
  });

  it("writes the calendar file when none exists", async () => {
    const { notes, texts } = listNotes({ "Wochenplan.md": "# Wochenplan\n" });
    await notes.exportMealPlan();
    expect(texts.get("Wochenplan.ics")).toContain("BEGIN:VCALENDAR");
  });

  it("writes a new note once when two adds arrive at the same time", async () => {
    const { notes, texts } = listNotes({}, { shoppingList: "Liste.md" });
    await Promise.all([
      notes.editShoppingList({ kind: "add", text: "2 Zwiebeln" }),
      notes.editShoppingList({ kind: "add", text: "Milch" }),
    ]);
    const text = texts.get("Liste.md") ?? "";
    expect(text.match(/Zwiebeln/g)).toHaveLength(1);
    expect(text.match(/Milch/g)).toHaveLength(1);
  });

  it("changes the note that appears while it is being created, keeping what is in it", async () => {
    const { notes, texts, files } = listNotes({}, { shoppingList: "Liste.md" }, ["LISTE.md"]);
    // The note appears at `create` with its own text (the fake gives it none, so only the add is there once).
    const r = await notes.editShoppingList({ kind: "add", text: "2 Zwiebeln" });
    expect(r?.changed).toBe(true);
    expect([...files.keys()]).toEqual(["LISTE.md"]);
    expect((texts.get("LISTE.md") ?? "").match(/Zwiebeln/g)).toHaveLength(1);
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

  it("follows a renamed list note only when no file is left under its path", () => {
    const rename = (existing: Record<string, string>) => {
      const t = listNotes(existing, { mealPlan: "Wochenplan.md" });
      t.notes.follow("Wochenplan.md", "Neu.md");
      return t.save;
    };
    expect(rename({ "Neu.md": "" })).toHaveBeenCalledWith({ mealPlan: "Neu.md" });
    expect(rename({ "Neu.md": "", "wochenplan.md": "" })).not.toHaveBeenCalled();
  });
});
