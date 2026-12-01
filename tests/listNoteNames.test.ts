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
import { moveListRecipes } from "../src/listRecipes";
import { fakeVault } from "./vaultFake";

function listNotes(
  existing: Record<string, string>,
  own: { mealPlan?: string; shoppingList?: string } = {},
  race?: string[] | Record<string, string>,
  caseSensitive = false,
) {
  const v = fakeVault(existing, { race, caseSensitive });
  const save = vi.fn(async () => {});
  const plugin = {
    app: { vault: v.vault },
    settings: { ...DEFAULTS, ...own },
    noteLang: () => "de" as const,
    stores: { path: () => "Läden.md" },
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
    const { notes, texts, files } = listNotes(
      {},
      { shoppingList: "Liste.md" },
      { "LISTE.md": "# Einkaufsliste\n- [ ] Milch\n" },
    );
    const r = await notes.editShoppingList({ kind: "add", text: "2 Zwiebeln" });
    expect(r?.changed).toBe(true);
    expect([...files.keys()]).toEqual(["LISTE.md"]);
    const text = texts.get("LISTE.md") ?? "";
    expect(text.match(/Zwiebeln/g)).toHaveLength(1);
    expect(text.match(/Milch/g)).toHaveLength(1);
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

  describe("follow", () => {
    const rename = (existing: Record<string, string>, old: string, now: string) => {
      const t = listNotes(existing, { mealPlan: "Wochenplan.md" }, undefined, true);
      t.notes.follow(old, now);
      return t.save;
    };
    it("follows the exact file although another spelling is next to it", () => {
      const save = rename({ "Neu.md": "", "wochenplan.md": "" }, "Wochenplan.md", "Neu.md");
      expect(save).toHaveBeenCalledWith({ mealPlan: "Neu.md" });
    });
    it("does not follow the rename of another spelling that the path did not point to", () => {
      expect(rename({ "Neu.md": "", "Wochenplan.md": "" }, "wochenplan.md", "Neu.md")).not.toHaveBeenCalled();
    });
    it("follows a rename that only changes the letter case", () => {
      const save = rename({ "wochenplan.md": "" }, "Wochenplan.md", "wochenplan.md");
      expect(save).toHaveBeenCalledWith({ mealPlan: "wochenplan.md" });
    });
    it("keeps the setting and the records under the same key after a letter case rename", async () => {
      const t = listNotes({ "einkaufsliste.md": "" }, { shoppingList: "Einkaufsliste.md" });
      const rec = { title: "Brot", at: 1 };
      const all = { "Einkaufsliste.md": { "Brot.md": rec } };
      t.notes.follow("Einkaufsliste.md", "einkaufsliste.md");
      const [[saved]] = t.save.mock.calls as unknown as [[{ shoppingList: string }]];
      expect(Object.keys(moveListRecipes(all as never, "Einkaufsliste.md", "einkaufsliste.md"))).toEqual([
        saved.shoppingList,
      ]);
    });
  });
});
