// Which layout a device uses and where the notes lie (ADR 0015): the real ListNotes on a fake vault. Test points of the ADR, self-written notes.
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

import { CARD, LIST, ONE, layoutSetup } from "./layoutHarness";

/** Makes a note with its folders (the fake vault's `create` does not make them). */
async function put(r: ReturnType<typeof layoutSetup>, path: string, text = "") {
  for (let i = path.indexOf("/"); i > 0; i = path.indexOf("/", i + 1)) r.folders.add(path.slice(0, i));
  await r.vault.create(path, text);
}

const STORES = "# Läden\n\n## Lidl\n- Place: Berlin\n";

describe("a new installation", () => {
  it("in an empty vault uses the tree, and nothing is written", async () => {
    const r = layoutSetup([], { newInstall: true });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
    expect(r.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
    expect(r.lists.mealPlanPath()).toBe("Better Cooking/Meal plan.md");
    expect(r.lists.storesPath()).toBe("Better Cooking/Stores.md");
    expect(r.lists.cardsPath()).toBe("Better Cooking/Private/Loyalty cards.md");
    expect(r.plugin.resolvedFolder()).toBe("Better Cooking/Recipes");
    expect(r.save).not.toHaveBeenCalled();
    expect(r.created).toEqual([]);
  });

  it("names the folders after the note language", () => {
    const r = layoutSetup([], { newInstall: true, lang: "de" });
    expect(r.lists.shoppingListPath()).toBe("Better Cooking/Einkaufsliste.md");
    expect(r.lists.storesPath()).toBe("Better Cooking/Läden.md");
    expect(r.lists.cardsPath()).toBe("Better Cooking/Privat/Kundenkarten.md");
  });

  it("stores no path after a write that touches no note's path", async () => {
    const r = layoutSetup([], { newInstall: true });
    await r.lists
      .addToShoppingList([
        { path: "x", title: "T", ingredients: [{ amount: "1", unit: "", name: "Mehl" } as never] } as never,
      ])
      .catch(() => undefined);
    const paths = ["shoppingList", "mealPlan", "storesNote", "cardsNote"] as const;
    for (const k of paths) expect(r.plugin.settings[k]).toBe("");
    expect(r.plugin.settings.folderAuto).toBe(true);
  });

  it("stays on the tree after a restart that follows a saved setting (the device-local memory)", async () => {
    const r = layoutSetup([], { newInstall: true });
    expect(r.lists.layout.current()).toBe("tree");
    // A typed folder and its first import: a plugin note, but at an explicit path.
    r.plugin.settings.folderAuto = false;
    r.plugin.settings.folder = "Rezepte";
    await put(r, "Rezepte/Brot.md", "# Brot");
    const restart = layoutSetup([], { newInstall: false, settings: r.plugin.settings }, r.vaultFake);
    restart.memory.value = r.memory.value;
    expect(restart.lists.layout.current()).toBe("tree");
    expect(restart.plugin.resolvedFolder()).toBe("Rezepte");
    expect(restart.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
  });

  it("a typed Recipes in the setup is an explicit Recipes and no old evidence", () => {
    const r = layoutSetup(
      { "Recipes/Brot.md": "# Brot" },
      { newInstall: true, settings: { folderAuto: false, folder: "Recipes" } },
    );
    expect(r.lists.layout.current()).toBe("tree");
    expect(r.plugin.resolvedFolder()).toBe("Recipes");
  });

  it("the memory ends when Better Cooking exists, and not when only an explicit note was made", async () => {
    const r = layoutSetup([], { newInstall: true, settings: { folderAuto: false, folder: "Rezepte" } });
    await put(r, "Rezepte/Brot.md", "# Brot");
    r.lists.layout.invalidate();
    expect(r.lists.layout.current()).toBe("tree");
    expect(r.memory.value).toBe("1");
    r.vaultFake.folders.add("Better Cooking");
    r.lists.vaultEvent("other", "Better Cooking");
    expect(r.lists.layout.current()).toBe("tree");
    expect(r.memory.value).toBeNull();
  });
});

describe("a device that is not a new install", () => {
  it("in an empty vault uses the old layout", () => {
    const r = layoutSetup([]);
    expect(r.lists.layout.current()).toBe("old");
    expect(r.lists.shoppingListPath()).toBe("Shopping list.md");
    expect(r.lists.storesPath()).toBe("Stores.md");
    expect(r.lists.cardsPath()).toBe("Loyalty cards.md");
    expect(r.plugin.resolvedFolder()).toBe("Recipes");
  });

  it("a second device (no data.json) in an old vault stays old, writes nothing and makes no Better Cooking folder", async () => {
    const r = layoutSetup({ "Recipes/Brot.md": "# Brot", "Einkaufsliste.md": LIST }, { newInstall: true, lang: "de" });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
    expect(r.lists.shoppingListPath()).toBe("Einkaufsliste.md");
    expect(r.plugin.resolvedFolder()).toBe("Recipes");
    expect(r.save).not.toHaveBeenCalled();
    expect(r.created).toEqual([]);
    expect(r.folders.has("Better Cooking")).toBe(false);
    // The vault has decided: the memory ends.
    expect(r.memory.value).toBeNull();
  });
});

describe("old evidence and the tree, the boundaries", () => {
  it("any of the candidate places gives old, none gives the tree if Better Cooking exists", async () => {
    const cases: Record<string, Record<string, string>> = {
      recipes: { "Recipes/A.md": "x" },
      list: { "Shopping list.md": LIST },
      prices: { "Preise/Lidl.md": "x" },
      plan: { "Wochenplan.md": "## 2026-11-30 · Montag\n- [[Zopf]] · 4 Portionen\n" },
      cards: { "Loyalty cards.md": CARD },
      stores: { "Stores.md": STORES },
    };
    for (const [name, files] of Object.entries(cases)) {
      const r = layoutSetup({ ...files, "Better Cooking/x.md": "" });
      await r.lists.settle();
      expect(r.lists.layout.current(), name).toBe("old");
    }
    const none = layoutSetup({ "Better Cooking/x.md": "" });
    expect(none.lists.layout.current()).toBe("tree");
  });

  it("an empty default-named list note is no evidence once it is read", async () => {
    const r = layoutSetup({ "Shopping list.md": "# Shopping list\n", "Better Cooking/x.md": "" });
    // Not read yet: counts as present.
    expect(r.lists.layout.current()).toBe("old");
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("a note below Better Cooking never is evidence, whatever its name", async () => {
    const r = layoutSetup({
      "Better Cooking/Shopping list.md": LIST,
      "Better Cooking/Prices/Lidl.md": "x",
      "Better Cooking/Recipes/A.md": "x",
    });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("a stray note in the tree never outweighs old evidence", async () => {
    const r = layoutSetup(
      { "Einkaufsliste.md": LIST, "Better Cooking/Prices/Lidl.md": "x" },
      { settings: { folderAuto: false, folder: "Rezepte" } },
    );
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
  });
});

describe("explicit paths are neutral", () => {
  it("an existing device with an explicit Recipes and a list at the top is old by the list, not by the recipes", async () => {
    const withList = layoutSetup(
      { "Recipes/A.md": "x", "Einkaufsliste.md": LIST, "Better Cooking/x.md": "" },
      { settings: { folderAuto: false } },
    );
    await withList.lists.settle();
    expect(withList.lists.layout.current()).toBe("old");
    const noList = layoutSetup({ "Recipes/A.md": "x", "Better Cooking/x.md": "" }, { settings: { folderAuto: false } });
    expect(noList.lists.layout.current()).toBe("tree");
  });

  it("a place that an explicit list path names is no evidence, for lists and for Stores and cards next to it", async () => {
    const r = layoutSetup(
      { "Küche/Liste.md": LIST, "Küche/Läden.md": STORES, "Better Cooking/x.md": "" },
      { settings: { shoppingList: "Küche/Liste.md" } },
    );
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("an old vault with only list notes and an own recipe folder, plus a stray list in the tree: old; with the list emptied: the tree by rule 2, the list with entries is still used", async () => {
    const files = { "Einkaufsliste.md": LIST, "Better Cooking/Shopping list.md": "# Shopping list\n" };
    const s = { settings: { folderAuto: false, folder: "Rezepte" } };
    const full = layoutSetup(files, s);
    await full.lists.settle();
    expect(full.lists.layout.current()).toBe("old");
    const emptied = layoutSetup({ ...files, "Einkaufsliste.md": "# Einkaufsliste\n" }, s);
    await emptied.lists.settle();
    expect(emptied.lists.layout.current()).toBe("tree");
    const real = layoutSetup(files, s);
    real.vaultFake.texts.set("Einkaufsliste.md", LIST);
    await real.lists.settle();
    expect(real.lists.shoppingListPath()).toBe("Einkaufsliste.md");
  });

  it("explicit paths win, and the keys at default are decided together", async () => {
    const r = layoutSetup(
      { "Better Cooking/x.md": "" },
      { settings: { cardsNote: "Meine/Karten.md", storesNote: "" } },
    );
    expect(r.lists.layout.current()).toBe("tree");
    expect(r.lists.cardsPath()).toBe("Meine/Karten.md");
    expect(r.lists.storesPath()).toBe("Better Cooking/Stores.md");
    expect(r.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
  });
});

describe("lists compete at both places", () => {
  it("the list with entries is used whatever the layout, both with entries ask", async () => {
    const tree = layoutSetup(
      { "Better Cooking/Shopping list.md": LIST, "Shopping list.md": "# Shopping list\n" },
      { newInstall: true },
    );
    await tree.lists.settle();
    expect(tree.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
    const both = layoutSetup({ "Better Cooking/Shopping list.md": LIST, "Shopping list.md": ONE });
    await both.lists.settle();
    expect(both.lists.choice("shoppingList").conflict?.map((f) => f.path)).toEqual([
      "Better Cooking/Shopping list.md",
      "Shopping list.md",
    ]);
    expect(both.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
  });

  it("with no entry anywhere the layout's place and the note language decide", async () => {
    const old = layoutSetup({ "Better Cooking/Shopping list.md": "# x\n", "Shopping list.md": "# x\n" });
    await old.lists.settle();
    // Empty notes at both places: the layout (old, no evidence) takes its place first.
    expect(old.lists.layout.current()).toBe("tree");
    expect(old.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
  });

  it("a phone with folderAuto true and a desktop with folderAuto false show the same list", async () => {
    const files = { "Better Cooking/Shopping list.md": LIST, "Shopping list.md": "# Shopping list\n" };
    const phone = layoutSetup(files, { settings: { folderAuto: true } });
    const desktop = layoutSetup(files, { settings: { folderAuto: false, folder: "Rezepte" } });
    await Promise.all([phone.lists.settle(), desktop.lists.settle()]);
    expect(phone.lists.shoppingListPath()).toBe(desktop.lists.shoppingListPath());
  });

  it("a hand-made list at the top of a tree vault makes the layout old, a list only in the tree is still reached", async () => {
    const r = layoutSetup({
      "Better Cooking/Shopping list.md": LIST,
      "Better Cooking/Stores.md": STORES,
      "Einkaufsliste.md": ONE,
    });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
    const only = layoutSetup({ "Better Cooking/Shopping list.md": LIST, "Better Cooking/x.md": "" });
    await only.lists.settle();
    expect(only.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
  });
});

describe("existing note first, Stores and cards notes", () => {
  it("a Stores note only in the tree is used while the old place is empty, and no second note appears at the old place", async () => {
    const r = layoutSetup({ "Better Cooking/Stores.md": STORES, "Einkaufsliste.md": LIST }, { lang: "de" });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
    expect(r.lists.storesPath()).toBe("Better Cooking/Stores.md");
    await r.stores.edit({ kind: "tip", store: "Lidl", text: "Plus" } as never).catch(() => undefined);
    expect([...r.files.keys()].filter((p) => p === "Läden.md")).toEqual([]);
    // Never pinned: found at the other layout's place.
    expect(r.plugin.settings.storesNote).toBe("");
  });

  it("once the Stores note exists at the layout's place it is used", async () => {
    const r = layoutSetup({ "Better Cooking/Stores.md": STORES, "Läden.md": STORES, "Einkaufsliste.md": LIST });
    await r.lists.settle();
    expect(r.lists.storesPath()).toBe("Läden.md");
  });

  it("in the tree the Stores note lies in Better Cooking whatever the list path is, in the old layout next to an explicit list path", async () => {
    const tree = layoutSetup({ "Better Cooking/x.md": "" }, { settings: { shoppingList: "Küche/Liste.md" } });
    expect(tree.lists.storesPath()).toBe("Better Cooking/Stores.md");
    const old = layoutSetup({ "Küche/Liste.md": LIST }, { settings: { shoppingList: "Küche/Liste.md" } });
    await old.lists.settle();
    expect(old.lists.storesPath()).toBe("Küche/Stores.md");
  });

  it("the old layout with only a stray list in the tree creates Stores and cards at the old place, never in Better Cooking, and pins nothing", async () => {
    const r = layoutSetup({ "Better Cooking/Shopping list.md": LIST, "Recipes/A.md": "x" });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
    expect(r.lists.shoppingListPath()).toBe("Better Cooking/Shopping list.md");
    expect(r.lists.storesPath()).toBe("Stores.md");
    expect(r.lists.cardsPath()).toBe("Loyalty cards.md");
    const listed = layoutSetup(
      { "Better Cooking/Shopping list.md": LIST, "Küche/Liste.md": "", "Recipes/A.md": "x" },
      { settings: { shoppingList: "Küche/Liste.md" } },
    );
    await listed.lists.settle();
    expect(listed.lists.storesPath()).toBe("Küche/Stores.md");
  });

  it("the language changed after the first start: folders and notes of either language name are found first", async () => {
    const r = layoutSetup({ "Better Cooking/Privat/Kundenkarten.md": CARD }, { newInstall: false, lang: "en" });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
    expect(r.lists.cardsPath()).toBe("Better Cooking/Privat/Kundenkarten.md");
  });
});

describe("the cards note", () => {
  it("in the tree: open note twice makes one note, nothing is pinned", async () => {
    const r = layoutSetup([], { newInstall: true });
    await r.cards.openNote();
    await r.cards.openNote();
    expect([...r.texts.keys()]).toEqual(["Better Cooking/Private/Loyalty cards.md"]);
    expect(r.save).not.toHaveBeenCalled();
  });

  it("in the tree: removing the last card and saving a new one writes the same note, also after a restart and in the other note language", async () => {
    const r = layoutSetup({ "Better Cooking/Private/Loyalty cards.md": CARD }, { newInstall: true });
    await r.lists.settle();
    const { readCards } = await import("../src/cardsNote");
    const [shop] = readCards(await r.cards.readText());
    await r.cards.edit({ kind: "remove", before: shop });
    const again = layoutSetup({}, { newInstall: true, lang: "de" }, r.vaultFake);
    await again.lists.settle();
    await again.cards.edit({ kind: "save", card: { name: "Neu", number: "7", type: "", photo: "" } });
    expect([...r.texts.keys()].filter((p) => p.endsWith(".md"))).toEqual(["Better Cooking/Private/Loyalty cards.md"]);
    expect(r.save).not.toHaveBeenCalled();
    expect(again.save).not.toHaveBeenCalled();
  });

  it("an empty default-named note in Privat is found, one next to the list in the old layout only with a card", async () => {
    const tree = layoutSetup(
      { "Better Cooking/Privat/Kundenkarten.md": "# Kundenkarten\n" },
      { newInstall: true, lang: "de" },
    );
    await tree.lists.settle();
    expect(tree.lists.cardsPath()).toBe("Better Cooking/Privat/Kundenkarten.md");
    const old = layoutSetup({ "Kundenkarten.md": "Ideen\n", "Einkaufsliste.md": LIST }, { lang: "de" });
    await old.lists.settle();
    expect(old.lists.cardsPath()).toBe("Loyalty cards.md");
  });

  it("the old layout pins a note at its old place and not one found in the tree", async () => {
    const r = layoutSetup({ "Recipes/A.md": "x" });
    await r.cards.openNote();
    expect(r.save).toHaveBeenCalledWith({ cardsNote: "Loyalty cards.md" });
    const other = layoutSetup({ "Better Cooking/Private/Loyalty cards.md": CARD, "Recipes/A.md": "x" });
    await other.lists.settle();
    expect(other.lists.cardsPath()).toBe("Better Cooking/Private/Loyalty cards.md");
    await other.cards.edit({ kind: "save", card: { name: "B", number: "2", type: "", photo: "" } });
    expect(other.save).not.toHaveBeenCalled();
  });
});

describe("pinBeside and follow", () => {
  it("changing the shopping list's path in the tree writes no path for the Stores or cards note; in the old layout it still pins them", async () => {
    const tree = layoutSetup({ "Better Cooking/Stores.md": STORES, "Better Cooking/Private/Loyalty cards.md": CARD });
    await tree.lists.settle();
    expect(tree.lists.layout.current()).toBe("tree");
    expect(tree.lists.pinBeside({ shoppingList: "Other/Liste.md" })).toEqual({ shoppingList: "Other/Liste.md" });
    const old = layoutSetup({ "Stores.md": STORES, "Shopping list.md": LIST });
    await old.lists.settle();
    old.lists.storesPath();
    expect(old.lists.pinBeside({ shoppingList: "Other/Liste.md" })).toEqual({
      shoppingList: "Other/Liste.md",
      storesNote: "Stores.md",
    });
  });

  it("follow pins a renamed note in both layouts and only that note", async () => {
    const tree = layoutSetup(
      { "Better Cooking/Shopping list.md": LIST, "Better Cooking/Stores.md": STORES },
      { newInstall: true },
    );
    await tree.lists.settle();
    tree.lists.shoppingListPath();
    tree.lists.storesPath();
    tree.vaultFake.files.delete("Better Cooking/Shopping list.md");
    tree.lists.follow("Better Cooking/Shopping list.md", "Better Cooking/Einkauf.md");
    expect(tree.save).toHaveBeenCalledWith({ shoppingList: "Better Cooking/Einkauf.md" });
    // The Stores note and Prices of the tree are no candidates: the layout stays the tree.
    await put(tree, "Better Cooking/Einkauf.md", LIST);
    tree.lists.vaultEvent("other", "Better Cooking/Einkauf.md", "Better Cooking/Shopping list.md");
    await tree.lists.settle();
    expect(tree.lists.layout.current()).toBe("tree");
  });
});

describe("recalculation", () => {
  it("creating, deleting and renaming Better Cooking itself, and the first note in Recipes of a new install, each give a new answer at the next look", async () => {
    const r = layoutSetup([], { newInstall: true });
    expect(r.lists.layout.current()).toBe("tree");
    await put(r, "Recipes/A.md", "x");
    r.lists.vaultEvent("other", "Recipes/A.md");
    expect(r.lists.layout.current()).toBe("old");
    r.files.delete("Recipes/A.md");
    r.folders.delete("Recipes");
    r.lists.vaultEvent("other", "Recipes");
    // A new install's memory ended with the old evidence: no memory, no tree.
    expect(r.lists.layout.current()).toBe("old");
  });

  it("deleting and renaming the folder Better Cooking itself works the layout out again", () => {
    const r = layoutSetup({ "Better Cooking/x.md": "" });
    expect(r.lists.layout.current()).toBe("tree");
    r.files.delete("Better Cooking/x.md");
    r.folders.delete("Better Cooking");
    r.lists.vaultEvent("other", "Better Cooking");
    expect(r.lists.layout.current()).toBe("old");
    r.folders.add("Better Cooking 2");
    r.folders.add("Better Cooking");
    r.lists.vaultEvent("other", "Better Cooking", "Better Cooking 2");
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("events outside the candidate places cost no recount, and a burst gives one recalculation", async () => {
    const r = layoutSetup({ "Better Cooking/x.md": "" });
    r.lists.layout.current();
    const n = r.lists.layout.collected;
    r.lists.vaultEvent("other", "Notes/a.md");
    r.lists.vaultEvent("modify", "Notes/a.md");
    r.lists.vaultEvent("other", "Better Cooking/Prices/Lidl.md");
    r.lists.layout.current();
    expect(r.lists.layout.collected).toBe(n);
    for (let i = 0; i < 20; i++) r.lists.vaultEvent("other", `Recipes/${i}.md`);
    r.lists.layout.current();
    r.lists.layout.current();
    expect(r.lists.layout.collected).toBe(n + 1);
  });

  it("renaming or deleting a candidate folder works the evidence out again", async () => {
    const r = layoutSetup({ "Recipes/A.md": "x", "Better Cooking/x.md": "" });
    expect(r.lists.layout.current()).toBe("old");
    r.files.delete("Recipes/A.md");
    r.folders.delete("Recipes");
    r.lists.vaultEvent("other", "Meine/A.md", "Recipes");
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("a settings change that touches a path key or folderAuto works it out again, also one that arrives in data.json", async () => {
    const r = layoutSetup({ "Recipes/A.md": "x", "Better Cooking/x.md": "" }, { settings: { folderAuto: false } });
    expect(r.lists.layout.current()).toBe("tree");
    // Clearing the recipe field: the top-level Recipes is a candidate at once.
    r.plugin.settings = { ...r.plugin.settings, folderAuto: true };
    expect(r.lists.layout.current()).toBe("old");
    r.plugin.settings = { ...r.plugin.settings, folderAuto: false };
    expect(r.lists.layout.current()).toBe("tree");
    await put(r, "Shopping list.md", LIST);
    r.plugin.settings = { ...r.plugin.settings, shoppingList: "Küche/Liste.md" };
    r.lists.vaultEvent("other", "Shopping list.md");
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("the old notes arrive after a note was made in the tree: the layout is old at the next look, nothing is moved or written", async () => {
    const r = layoutSetup([], { newInstall: true });
    await put(r, "Better Cooking/Shopping list.md", ONE);
    r.lists.vaultEvent("other", "Better Cooking/Shopping list.md");
    expect(r.lists.layout.current()).toBe("tree");
    await put(r, "Einkaufsliste.md", LIST);
    r.lists.vaultEvent("other", "Einkaufsliste.md");
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
    expect(r.save).not.toHaveBeenCalled();
    expect(r.files.has("Better Cooking/Shopping list.md")).toBe(true);
  });

  it("the layout turns from the tree to the old places at run time: the notice about the move command is asked for once, and not for a first look or a turn the other way", async () => {
    const r = layoutSetup([], { newInstall: true });
    await put(r, "Better Cooking/Shopping list.md", ONE);
    r.lists.vaultEvent("other", "Better Cooking/Shopping list.md");
    expect(r.lists.layout.current()).toBe("tree");
    await Promise.resolve();
    expect(r.plugin.layoutFlipped).not.toHaveBeenCalled();
    await put(r, "Einkaufsliste.md", LIST);
    r.lists.vaultEvent("other", "Einkaufsliste.md");
    expect(r.lists.layout.current()).toBe("old");
    await Promise.resolve();
    expect(r.plugin.layoutFlipped).toHaveBeenCalledTimes(1);
    // Nothing new while it stays old, and no call when it turns back.
    r.lists.vaultEvent("other", "Einkaufsliste.md");
    expect(r.lists.layout.current()).toBe("old");
    r.files.delete("Einkaufsliste.md");
    r.lists.vaultEvent("other", "Einkaufsliste.md");
    expect(r.lists.layout.current()).toBe("tree");
    await Promise.resolve();
    expect(r.plugin.layoutFlipped).toHaveBeenCalledTimes(1);
  });

  it("a list note that gets its entries by modify triggers the recalculation", async () => {
    const r = layoutSetup({ "Shopping list.md": "# Shopping list\n", "Better Cooking/x.md": "" });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
    r.vaultFake.texts.set("Shopping list.md", LIST);
    r.vaultFake.files.get("Shopping list.md")!.stat.mtime = 2;
    r.lists.vaultEvent("modify", "Shopping list.md");
    expect(r.lists.layout.current()).toBe("old");
  });

  it("a write waits for the read of a changed list note and does not land in the old layout's folder meanwhile", async () => {
    const r = layoutSetup({
      "Shopping list.md": "# Shopping list\n",
      "Better Cooking/Stores.md": "",
    });
    await r.lists.settle();
    expect(r.plugin.resolvedFolder()).toBe("Better Cooking/Recipes");
    // The user edits the note without a checkbox: it is unread until it is counted again, and an unread note counts as present.
    r.vaultFake.texts.set("Shopping list.md", "# Shopping list\nonly words\n");
    r.vaultFake.files.get("Shopping list.md")!.stat.mtime = 2;
    const settle = vi.spyOn(r.lists, "settle");
    r.lists.vaultEvent("modify", "Shopping list.md");
    expect(settle).toHaveBeenCalledTimes(1);
    expect(r.plugin.resolvedFolder()).toBe("Recipes");
    expect(await r.lists.recipeFolderForWrite()).toBe("Better Cooking/Recipes");
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("a modify of a note that is no list note costs no read", async () => {
    const r = layoutSetup({ "Better Cooking/Recipes/Brot.md": "# Brot", "Notes.md": "x" });
    const settle = vi.spyOn(r.lists, "settle");
    r.lists.vaultEvent("modify", "Notes.md");
    expect(settle).not.toHaveBeenCalled();
  });

  it("an empty vault without a default-named list note is decided without a read", async () => {
    const r = layoutSetup({ "Better Cooking/x.md": "" });
    const read = vi.spyOn(r.vault, "cachedRead");
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
    expect(read).not.toHaveBeenCalled();
  });
});

describe("before layout ready", () => {
  it("everything resolves the old way, nothing is cached and no memory ends", () => {
    const r = layoutSetup({ "Better Cooking/x.md": "" }, { newInstall: true, ready: false });
    expect(r.lists.layout.current()).toBe("old");
    expect(r.lists.shoppingListPath()).toBe("Shopping list.md");
    expect(r.memory.value).toBe("1");
    r.workspace.layoutReady = true;
    expect(r.lists.layout.current()).toBe("tree");
  });
});

describe("the recipe folder", () => {
  it("a stored folder with folderAuto false is explicit: the top level, Recipes, another path, also in a vault with the tree", () => {
    const tree = { "Better Cooking/x.md": "" };
    expect(layoutSetup(tree, { settings: { folderAuto: false, folder: "" } }).plugin.resolvedFolder()).toBe("");
    expect(layoutSetup(tree, { settings: { folderAuto: false, folder: "Recipes" } }).plugin.resolvedFolder()).toBe(
      "Recipes",
    );
    expect(layoutSetup(tree, { settings: { folderAuto: false, folder: "Rezepte" } }).plugin.resolvedFolder()).toBe(
      "Rezepte",
    );
  });

  it("automatic: the layout's place; the other layout's folder only if the layout's holds no note and the other does", () => {
    expect(layoutSetup({ "Better Cooking/x.md": "" }).plugin.resolvedFolder()).toBe("Better Cooking/Recipes");
    expect(layoutSetup([]).plugin.resolvedFolder()).toBe("Recipes");
    // A hand-made list at the top makes the layout old, the tree holds the library: the folder stays the tree's.
    const list = layoutSetup({ "Einkaufsliste.md": LIST, "Better Cooking/Recipes/A.md": "x" });
    expect(list.lists.layout.current()).toBe("old");
    expect(list.plugin.resolvedFolder()).toBe("Better Cooking/Recipes");
    // A processor's note in the top-level Recipes: the layout's (old) folder is used.
    const both = layoutSetup({ "Recipes/B.md": "x", "Better Cooking/Recipes/A.md": "x" });
    expect(both.plugin.resolvedFolder()).toBe("Recipes");
  });
});
