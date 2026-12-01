// Where the cards note is and how it is found (#238, ADR 0012): the same rules as the Stores note (src/listFiles.ts), plus that a
// default-named note is the cards note only if it has cards, and that the plugin pins the note it creates. Self-written notes.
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

import { readCards } from "../src/cardsNote";
import { CardsService } from "../src/cardsService";
import { ListNotes } from "../src/listNotes";
import { DEFAULTS } from "../src/settings";
import { fakeVault } from "./vaultFake";

interface Setup {
  own?: string;
  stores?: string;
  list?: string;
  lang?: "de" | "en";
}

function setup(existing: Record<string, string>, o: Setup = {}) {
  const v = fakeVault(existing);
  const save = vi.fn(async (c: object) => void Object.assign(plugin.settings, c));
  const plugin = {
    app: {
      vault: v.vault,
      workspace: { getLeaf: () => ({ openFile: vi.fn(async () => undefined) }) },
      metadataCache: { getFileCache: () => ({ frontmatter: undefined }) },
    },
    settings: { ...DEFAULTS, cardsNote: o.own ?? "", storesNote: o.stores ?? "", shoppingList: o.list ?? "" },
    noteLang: () => o.lang ?? "en",
    noteFormat: () => ({ fields: { type: "typ" } }),
    save,
  };
  const lists = new ListNotes(plugin as never);
  const cards = new CardsService({
    app: plugin.app as never,
    noteLang: plugin.noteLang,
    lists,
    own: () => plugin.settings.cardsNote,
    pin: (cardsNote) => save({ cardsNote }),
  });
  return { ...v, lists, plugin, save, cards };
}

const CARD = "# Kundenkarten\n\n## Shop\n- Number: 4006381333931\n- Type: EAN-13\n";

describe("the path of the cards note", () => {
  it("is the default of the note language next to the shopping list", () => {
    expect(setup({}).lists.cardsPath()).toBe("Loyalty cards.md");
    expect(setup({}, { lang: "de" }).lists.cardsPath()).toBe("Kundenkarten.md");
    expect(setup({}, { lang: "de", list: "Küche/Liste.md" }).lists.cardsPath()).toBe("Küche/Kundenkarten.md");
  });

  it("adopts a default-named note once it is counted to have cards, and not one without", async () => {
    const mine = setup({ "Loyalty cards.md": CARD });
    await mine.lists.settle();
    expect(mine.lists.cardsPath()).toBe("Loyalty cards.md");
    const foreign = setup({ "Kundenkarten.md": "# Kundenkarten\n\nIdeen für Geschenke\n" }, { lang: "de" });
    // Not counted yet: taken for the cards note, as the lists are.
    expect(foreign.lists.cardsPath()).toBe("Kundenkarten.md");
    await foreign.lists.settle();
    expect(foreign.lists.cardsPath()).toBe("Loyalty cards.md");
  });

  it("counts a section with only a photo as a card", async () => {
    const r = setup({ "Loyalty cards.md": "## Foto\n![[karte.png]]\n" });
    await r.lists.settle();
    expect(r.lists.cardsPath()).toBe("Loyalty cards.md");
    expect(r.lists.choice("cardsNote").path).toBe("Loyalty cards.md");
  });

  it("takes the other default name when one is held by a note without cards, else a free name", async () => {
    const one = setup({ "Kundenkarten.md": "Ideen\n" }, { lang: "de" });
    await one.lists.settle();
    expect(one.lists.cardsPath()).toBe("Loyalty cards.md");
    const both = setup({ "Kundenkarten.md": "Ideen\n", "Loyalty cards.md": "Mehr Ideen\n" }, { lang: "de" });
    await both.lists.settle();
    expect(both.lists.cardsPath()).toBe("Kundenkarten 2.md");
    expect(both.lists.isListNote("Kundenkarten.md")).toBe(false);
  });

  it("takes a path of the setting, but not one another note of the plugin uses", () => {
    expect(setup({}, { own: "Meine/Karten" }).lists.cardsPath()).toBe("Meine/Karten.md");
    expect(setup({}, { own: "Einkaufsliste.md", list: "Einkaufsliste.md" }).lists.cardsPath()).toBe("Loyalty cards.md");
    expect(setup({}, { own: "Läden.md", stores: "Läden.md" }).lists.cardsPath()).toBe("Loyalty cards.md");
  });

  it("reports two notes with cards as a conflict, like the lists", async () => {
    const r = setup({ "Kundenkarten.md": CARD, "Loyalty cards.md": `${CARD}\n## B\n- Number: 2\n` });
    await r.lists.settle();
    expect(r.lists.choice("cardsNote").conflict?.map((f) => f.path)).toEqual(["Loyalty cards.md", "Kundenkarten.md"]);
  });
});

describe("is the cards note", () => {
  it("is true for the note in use and for a set path, false for a default-named note without cards after counting", async () => {
    const r = setup({ "Kundenkarten.md": "Ideen\n" }, { lang: "de" });
    expect(r.lists.isListNote("Kundenkarten.md")).toBe(true); // before counting
    await r.lists.settle();
    expect(r.lists.isListNote("Kundenkarten.md")).toBe(false);
    expect(r.lists.isListNote("Loyalty cards.md")).toBe(true);
    expect(setup({}, { own: "Shops/Karten.md" }).lists.isListNote("shops/karten.md")).toBe(true);
  });
});

describe("the shopping list moves", () => {
  it("pins a cards note that was found next to it and has cards, in the same save", async () => {
    const r = setup({ "K/Loyalty cards.md": CARD }, { list: "K/Liste.md" });
    await r.lists.settle();
    expect(r.lists.pinBeside({ shoppingList: "Other/Liste.md" })).toEqual({
      shoppingList: "Other/Liste.md",
      cardsNote: "K/Loyalty cards.md",
    });
  });

  it("pins nothing for a note not counted, one without cards, a set path or another folder", async () => {
    const notCounted = setup({ "K/Loyalty cards.md": CARD }, { list: "K/Liste.md" });
    expect(notCounted.lists.pinBeside({ shoppingList: "Other/L.md" })).toEqual({ shoppingList: "Other/L.md" });
    const empty = setup({ "K/Loyalty cards.md": "Ideen\n" }, { list: "K/Liste.md" });
    await empty.lists.settle();
    expect(empty.lists.pinBeside({ shoppingList: "Other/L.md" })).toEqual({ shoppingList: "Other/L.md" });
    const own = setup({ "K/Loyalty cards.md": CARD }, { list: "K/Liste.md", own: "C.md" });
    expect(own.lists.pinBeside({ shoppingList: "Other/L.md" })).toEqual({ shoppingList: "Other/L.md" });
    const sameDir = setup({ "K/Loyalty cards.md": CARD }, { list: "K/Liste.md" });
    await sameDir.lists.settle();
    expect(sameDir.lists.pinBeside({ shoppingList: "K/Renamed.md" })).toEqual({ shoppingList: "K/Renamed.md" });
  });
});

describe("the plugin makes the note", () => {
  it("pins the note it creates, and a photo-only card is found again after counting", async () => {
    const r = setup({});
    const done = await r.cards.edit({ kind: "save", card: { name: "Foto", number: "", type: "", photo: "karte.png" } });
    expect(done?.result).toBe("ok");
    expect(r.save).toHaveBeenCalledWith({ cardsNote: "Loyalty cards.md" });
    await r.lists.settle();
    expect(r.lists.cardsPath()).toBe("Loyalty cards.md");
    expect(readCards(await r.cards.readText()).map((c) => [c.name, c.photo])).toEqual([["Foto", "karte.png"]]);
  });

  it("pins a note under a name that is not a default, and writes the next card into the same note", async () => {
    const r = setup({ "Kundenkarten.md": "Ideen\n", "Loyalty cards.md": "Mehr\n" }, { lang: "de" });
    await r.lists.settle();
    await r.cards.edit({ kind: "save", card: { name: "A", number: "1", type: "", photo: "" } });
    expect(r.save).toHaveBeenCalledWith({ cardsNote: "Kundenkarten 2.md" });
    await r.cards.edit({ kind: "save", card: { name: "B", number: "2", type: "", photo: "" } });
    expect(readCards(r.texts.get("Kundenkarten 2.md")!).map((c) => c.name)).toEqual(["A", "B"]);
    expect(r.texts.get("Kundenkarten.md")).toBe("Ideen\n");
    expect(r.save).toHaveBeenCalledTimes(1);
  });

  it("opening the note creates and pins it once: another click opens the same note", async () => {
    const r = setup({});
    await r.cards.openNote();
    await r.cards.openNote();
    expect(r.save).toHaveBeenCalledTimes(1);
    expect(r.save).toHaveBeenCalledWith({ cardsNote: "Loyalty cards.md" });
    expect([...r.texts.keys()]).toEqual(["Loyalty cards.md"]);
    expect(r.texts.get("Loyalty cards.md")).toBe("# Loyalty cards\n");
  });

  it("never writes over a note that shows up while it opens", async () => {
    const r = setup({ "Loyalty cards.md": "Mine\n" });
    await r.cards.openNote();
    expect(r.texts.get("Loyalty cards.md")).toBe("Mine\n");
  });

  it("pins on every write while no path is set: delete the last card, then add a new one, in the same note", async () => {
    const r = setup({ "Loyalty cards.md": CARD });
    await r.lists.settle();
    const [shop] = readCards(await r.cards.readText());
    const gone = await r.cards.edit({ kind: "remove", before: shop });
    expect(gone?.result).toBe("ok");
    expect(r.plugin.settings.cardsNote).toBe("Loyalty cards.md");
    // The note has no card now; without the pin it would no longer be taken for the cards note.
    await r.lists.settle();
    await r.cards.edit({ kind: "save", card: { name: "Neu", number: "7", type: "", photo: "" } });
    expect([...r.texts.keys()]).toEqual(["Loyalty cards.md"]);
    expect(readCards(r.texts.get("Loyalty cards.md")!).map((c) => c.name)).toEqual(["Neu"]);
  });

  it("does not pin a set path again, nor anything for a refused change", async () => {
    const own = setup({ "Meine.md": CARD }, { own: "Meine.md" });
    await own.cards.edit({ kind: "save", card: { name: "B", number: "2", type: "", photo: "" } });
    expect(own.save).not.toHaveBeenCalled();
    const r = setup({ "Loyalty cards.md": CARD });
    await r.lists.settle();
    const [shop] = readCards(await r.cards.readText());
    r.texts.set("Loyalty cards.md", CARD.replace("4006381333931", "4006381333948"));
    const refused = await r.cards.edit({ kind: "save", card: { ...shop, number: "5" }, before: shop });
    expect(refused?.result).toBe("conflict");
    expect(r.save).not.toHaveBeenCalled();
  });

  it("creates and pins nothing for a card the dialog knew when the note is not there", async () => {
    const r = setup({});
    const card = { name: "Weg", number: "1", type: "" as const, photo: "", index: 0, sig: "x", extra: 0 };
    const done = await r.cards.edit({ kind: "save", card, before: card });
    expect(done?.result).toBe("conflict");
    expect(r.texts.size).toBe(0);
    expect(r.save).not.toHaveBeenCalled();
  });

  it("opening the note pins it also when it exists and no path is set", async () => {
    const r = setup({ "Loyalty cards.md": CARD });
    await r.lists.settle();
    await r.cards.openNote();
    expect(r.save).toHaveBeenCalledWith({ cardsNote: "Loyalty cards.md" });
  });
});
