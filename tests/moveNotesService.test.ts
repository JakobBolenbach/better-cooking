// The move command on a fake vault (ADR 0015): the plan, the pinning, the moves one at a time, the paths that follow, the mark for the pair, an
// interrupted run, and the refused price fetch while the mark is set. Self-written notes.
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
    static shown: string[] = [];
    constructor(message?: string) {
      Notice.shown.push(message ?? "");
    }
  }
  return { TFile, Notice, normalizePath: (p: string) => p, requestUrl: vi.fn() };
});

import { Notice } from "obsidian";
import { PriceCatalogs } from "../src/priceCatalogService";
import { PriceFetcher } from "../src/fetchPricesService";
import { ReceiptsService } from "../src/receiptsService";
import { MARKER_HEAD } from "../src/receiptNote";
import { MoveNotes } from "../src/moveNotesService";
import { CARD, LIST, layoutSetup } from "./layoutHarness";

const STORES = "# Läden\n\n## Lidl\n- Place: Berlin\n";
const OLD = {
  "Einkaufsliste.md": LIST,
  "Wochenplan.md": "## 2026-11-30 · Montag\n- [[Zopf]] · 4 Portionen\n",
  "Läden.md": STORES,
  "Kundenkarten.md": CARD,
  "Preise/Lidl.md": "price note",
  "Recipes/Brot.md": "# Brot",
  "Recipes/Bilder/Brot Titelbild.webp": "img",
};

/** The fake vault with `fileManager.renameFile` for notes and folders, and the move command over it. */
function move(files: Record<string, string> = OLD, o: { failOn?: string; settings?: object } = {}) {
  const r = layoutSetup(files, { lang: "de", settings: o.settings as never });
  const v = r.vaultFake;
  const getFolder = v.vault.getFolderByPath;
  v.vault.getFolderByPath = ((p: string) => {
    const f = getFolder(p);
    return f ? (Object.defineProperty(Object.create(f as object), "path", { value: p }) as unknown) : null;
  }) as never;
  // Obsidian's lookup finds folders too.
  const getFile = v.vault.getAbstractFileByPath;
  v.vault.getAbstractFileByPath = ((p: string) => getFile(p) ?? v.vault.getFolderByPath(p)) as never;
  const renames: [string, string][] = [];
  const fields: [string, Record<string, unknown>][] = [];
  /** The four stored note paths right after each rename, once Obsidian's listeners (`follow`) have run and before the command's own write. */
  const stored: string[] = [];
  const fileManager = {
    processFrontMatter: async (f: { path: string }, fn: (fm: Record<string, unknown>) => void) => {
      const fm: Record<string, unknown> = {};
      fn(fm);
      fields.push([f.path, fm]);
      const text = v.texts.get(f.path) ?? "";
      if (typeof fm.original === "string")
        v.texts.set(f.path, text.replace(/^original:.*$/m, `original: "${fm.original}"`));
    },
    renameFile: async (f: { path: string }, to: string) => {
      // The file object takes the new path below, like Obsidian's: the old one is kept for the events.
      const from = f.path;
      if (o.failOn && from === o.failOn) throw new Error("Disk full.");
      renames.push([from, to]);
      for (const p of [...v.files.keys()]) {
        if (p === from || p.startsWith(`${from}/`)) {
          const file = v.files.get(p)!;
          v.files.delete(p);
          const now = to + p.slice(from.length);
          (file as { path: string }).path = now;
          v.files.set(now, file);
          v.texts.set(now, v.texts.get(p) ?? "");
          v.texts.delete(p);
        }
      }
      for (const d of [...v.folders]) {
        if (d === from || d.startsWith(`${from}/`)) {
          v.folders.delete(d);
          v.folders.add(to + d.slice(from.length));
        }
      }
      // The two listeners of main.ts for Obsidian's rename event: the layout's, then the one that stores a renamed note's path (`follow`).
      r.lists.vaultEvent("other", to, from);
      r.lists.follow(from, to);
      const k = r.plugin.settings;
      stored.push([k.shoppingList, k.mealPlan, k.storesNote, k.cardsNote].filter(Boolean).join("|"));
    },
  };
  (r.plugin.app as Record<string, unknown>).fileManager = fileManager;
  (r.plugin.app.metadataCache as Record<string, unknown>).resolvedLinks = {
    "Recipes/Brot.md": { "Recipes/Bilder/Brot Titelbild.webp": 1, "Einkaufsliste.md": 1 },
    "Notiz.md": { "Recipes/Brot.md": 2, "Wochenplan.md": 1 },
  };
  const catalogs = new PriceCatalogs({ app: r.plugin.app as never, noteLang: () => "de", lists: r.lists });
  const receipts = new ReceiptsService({
    app: r.plugin.app as never,
    noteLang: () => "de",
    settings: () => r.plugin.settings,
    lists: r.lists,
    stores: r.stores,
  });
  const mover = new MoveNotes({
    app: r.plugin.app as never,
    noteLang: () => "de",
    lists: r.lists,
    catalogs,
    settings: () => r.plugin.settings,
    save: (c) => r.save(c),
    recipeFolder: () => r.plugin.resolvedFolder(),
    receipts: () => receipts.markedReceipts(),
  });
  return { ...r, mover, renames, fields, stored, catalogs, v };
}

describe("the plan", () => {
  it("lists every note and folder with its links, in order", async () => {
    const r = move();
    const plan = await r.mover.plan();
    expect(plan.items.map((m) => [m.kind, m.from, m.to, m.links])).toEqual([
      ["shoppingList", "Einkaufsliste.md", "Better Cooking/Einkaufsliste.md", 1],
      ["mealPlan", "Wochenplan.md", "Better Cooking/Wochenplan.md", 1],
      ["storesNote", "Läden.md", "Better Cooking/Läden.md", 0],
      ["cardsNote", "Kundenkarten.md", "Better Cooking/Privat/Kundenkarten.md", 0],
      ["prices", "Preise", "Better Cooking/Preise", 0],
      ["recipes", "Recipes", "Better Cooking/Recipes", 2],
    ]);
    expect(r.save).not.toHaveBeenCalled();
    expect(r.renames).toEqual([]);
  });

  it("is empty when everything lies in the tree already, or nothing is there", async () => {
    expect((await move({}).mover.plan()).items).toEqual([]);
    const tree = move(
      { "Better Cooking/Shopping list.md": LIST, "Better Cooking/Recipes/A.md": "x" },
      { settings: { shoppingList: "Better Cooking/Shopping list.md" } },
    );
    expect((await tree.mover.plan()).items).toEqual([]);
  });

  it("names a collision and blocks that move, and the pair with it", async () => {
    const r = move({ ...OLD, "Better Cooking/Wochenplan.md": "x", "Better Cooking/Preise/Aldi.md": "x" });
    const plan = await r.mover.plan();
    expect(plan.items.find((m) => m.kind === "mealPlan")?.collision).toBe("exists");
    expect(plan.items.find((m) => m.kind === "prices")?.collision).toBe("exists");
    expect(plan.items.find((m) => m.kind === "storesNote")?.collision).toBe("pair");
  });
});

describe("the run", () => {
  it("pins the paths, moves one file at a time with the file manager, and sets the stored paths", async () => {
    const r = move();
    const plan = await r.mover.plan();
    const done = await r.mover.run(plan);
    expect(done).toEqual({ moved: 6 });
    expect(r.renames).toEqual([
      ["Einkaufsliste.md", "Better Cooking/Einkaufsliste.md"],
      ["Wochenplan.md", "Better Cooking/Wochenplan.md"],
      ["Läden.md", "Better Cooking/Läden.md"],
      ["Kundenkarten.md", "Better Cooking/Privat/Kundenkarten.md"],
      ["Preise", "Better Cooking/Preise"],
      ["Recipes", "Better Cooking/Recipes"],
    ]);
    const s = r.plugin.settings;
    expect([s.shoppingList, s.mealPlan, s.storesNote, s.cardsNote]).toEqual([
      "Better Cooking/Einkaufsliste.md",
      "Better Cooking/Wochenplan.md",
      "Better Cooking/Läden.md",
      "Better Cooking/Privat/Kundenkarten.md",
    ]);
    expect([s.folder, s.folderAuto]).toEqual(["Better Cooking/Recipes", false]);
    expect(s.moveUnfinished).toBe("");
    // Nothing is deleted: every file is still there, under its new path.
    expect([...r.files.keys()].sort()).toEqual(
      [
        "Better Cooking/Einkaufsliste.md",
        "Better Cooking/Wochenplan.md",
        "Better Cooking/Läden.md",
        "Better Cooking/Privat/Kundenkarten.md",
        "Better Cooking/Preise/Lidl.md",
        "Better Cooking/Recipes/Brot.md",
        "Better Cooking/Recipes/Bilder/Brot Titelbild.webp",
      ].sort(),
    );
    // The second run has nothing to do.
    expect((await r.mover.plan()).items).toEqual([]);
  });

  it("with follow active the stored path is the new one after each move, and the command's own write agrees", async () => {
    const r = move();
    await r.mover.run(await r.mover.plan());
    // After the first move (the list) the list key holds the new path while the others are still the pins of the old places.
    expect(r.stored[0]).toBe("Better Cooking/Einkaufsliste.md|Wochenplan.md|Läden.md|Kundenkarten.md");
    expect(r.stored[3]).toBe(
      "Better Cooking/Einkaufsliste.md|Better Cooking/Wochenplan.md|Better Cooking/Läden.md|Better Cooking/Privat/Kundenkarten.md",
    );
    const s = r.plugin.settings;
    expect([s.shoppingList, s.mealPlan, s.storesNote, s.cardsNote]).toEqual([
      "Better Cooking/Einkaufsliste.md",
      "Better Cooking/Wochenplan.md",
      "Better Cooking/Läden.md",
      "Better Cooking/Privat/Kundenkarten.md",
    ]);
    expect(s.moveUnfinished).toBe("");
  });

  it("the keys that are paths follow the moved folder and list, whatever events Obsidian sends", async () => {
    const r = move(OLD, {
      settings: {
        coverUrls: { "Recipes/Brot.md": "https://example.org/a.jpg", "Other/X.md": "https://example.org/b.jpg" },
        listRecipes: { "Einkaufsliste.md": { "Recipes/Brot.md": { parts: [], title: "Brot", at: 1 } } },
      },
    });
    await r.mover.run(await r.mover.plan());
    const s = r.plugin.settings;
    expect(Object.keys(s.coverUrls).sort()).toEqual(["Better Cooking/Recipes/Brot.md", "Other/X.md"]);
    expect(Object.keys(s.listRecipes)).toEqual(["Better Cooking/Einkaufsliste.md"]);
    expect(Object.keys(s.listRecipes["Better Cooking/Einkaufsliste.md"])).toEqual(["Better Cooking/Recipes/Brot.md"]);
  });

  it("the paths in open jobs follow the moved recipe folder, whatever events Obsidian sends for the notes inside", async () => {
    const files = {
      ...OLD,
      "Recipes/Verbesserungen/job-1.md": "proposal",
      "Recipes/Fehler/job-2.md": "failure",
    };
    const jobs = [
      {
        id: "job-1",
        input: "x",
        kind: "text",
        since: 1,
        processor: "claude" as const,
        improve: true as const,
        note: "Recipes/Brot.md",
        review: { proposal: "Recipes/Verbesserungen/job-1.md", target: "Recipes/Brot.md" },
      },
      {
        id: "job-2",
        input: "y",
        kind: "text",
        since: 2,
        processor: "claude" as const,
        failedNote: "Recipes/Fehler/job-2.md",
        retryOf: [{ job: "job-0", note: "Recipes/Fehler/job-0.md" }],
      },
      { id: "job-3", input: "z", kind: "text", since: 3, processor: "claude" as const, note: "Other/Elsewhere.md" },
    ];
    const r = move(files, { settings: { jobs } });
    await r.mover.run(await r.mover.plan());
    const [a, b, c] = r.plugin.settings.jobs;
    expect(a).toMatchObject({
      note: "Better Cooking/Recipes/Brot.md",
      review: {
        proposal: "Better Cooking/Recipes/Verbesserungen/job-1.md",
        target: "Better Cooking/Recipes/Brot.md",
      },
    });
    expect(b.failedNote).toBe("Better Cooking/Recipes/Fehler/job-2.md");
    expect(b.retryOf).toEqual([{ job: "job-0", note: "Better Cooking/Recipes/Fehler/job-0.md" }]);
    expect(c.note).toBe("Other/Elsewhere.md");
  });

  it("moves nothing over an existing file", async () => {
    const r = move({ ...OLD, "Better Cooking/Wochenplan.md": "mine" });
    await r.mover.run(await r.mover.plan());
    expect(r.v.texts.get("Better Cooking/Wochenplan.md")).toBe("mine");
    expect(r.files.has("Wochenplan.md")).toBe(true);
    expect(r.renames.map(([from]) => from)).not.toContain("Wochenplan.md");
  });

  it("sets the unfinished mark before the first of the pair and removes it after both", async () => {
    const marks: string[] = [];
    const r = move();
    r.save.mockImplementation(async (c: object) => {
      if ("moveUnfinished" in c) marks.push(`${(c as { moveUnfinished: string }).moveUnfinished}@${r.renames.length}`);
      Object.assign(r.plugin.settings, c);
    });
    await r.mover.run(await r.mover.plan());
    // Set after the shopping list and meal plan (two renames), before the Stores note; removed after the last.
    expect(marks[0]).toBe("Preise@2");
    expect(marks[marks.length - 1]).toBe("@6");
  });

  it("an interrupted run between the pair keeps the mark, and a second run finishes the prices folder alone", async () => {
    const first = move(OLD, { failOn: "Preise" });
    const done = await first.mover.run(await first.mover.plan());
    expect(done.failedAt).toBe("Preise");
    expect(first.plugin.settings.moveUnfinished).toBe("Preise");
    expect(first.files.has("Better Cooking/Läden.md")).toBe(true);
    expect(first.files.has("Preise/Lidl.md")).toBe(true);
    expect(Notice).toBeDefined();
    // Run again with the file manager working: the same vault, the mark in the settings.
    const second = move(OLD, { settings: { ...first.plugin.settings } });
    // The vault of the second run is the interrupted one.
    for (const [p, f] of first.files) if (!second.files.has(p)) second.files.set(p, f);
    for (const p of [...second.files.keys()]) if (!first.files.has(p)) second.files.delete(p);
    for (const [p, t] of first.v.texts) second.v.texts.set(p, t);
    second.folders.clear();
    for (const d of first.folders) second.folders.add(d);
    second.plugin.settings.shoppingList = first.plugin.settings.shoppingList;
    const plan = await second.mover.plan();
    expect(plan.items.find((m) => m.kind === "prices")?.from).toBe("Preise");
    expect(plan.items.find((m) => m.kind === "storesNote")).toBeUndefined();
    await second.mover.run(plan);
    expect(second.plugin.settings.moveUnfinished).toBe("");
    expect(second.files.has("Better Cooking/Preise/Lidl.md")).toBe(true);
    expect([...second.files.keys()].filter((p) => p.startsWith("Preise/"))).toEqual([]);
  });

  it("clears a mark when there is no prices folder left to move", async () => {
    const r = move(
      { "Better Cooking/Läden.md": STORES },
      { settings: { moveUnfinished: "Preise", storesNote: "Better Cooking/Läden.md" } },
    );
    const plan = await r.mover.plan();
    expect(plan.clearMark).toBe(true);
    await r.mover.run(plan);
    expect(r.plugin.settings.moveUnfinished).toBe("");
  });
});

describe("a second run with a folder at the target of the prices", () => {
  it("keeps the mark and shows the old prices folder as blocked, so the pair is not split for good", async () => {
    const r = move(
      { "Better Cooking/Läden.md": STORES, "Preise/Lidl.md": "old", "Better Cooking/Preise/Aldi.md": "other" },
      { settings: { moveUnfinished: "Preise", storesNote: "Better Cooking/Läden.md" } },
    );
    const plan = await r.mover.plan();
    expect(plan.clearMark).toBe(false);
    expect(plan.items.find((m) => m.kind === "prices")).toMatchObject({ from: "Preise", collision: "exists" });
    await r.mover.run(plan);
    expect(r.plugin.settings.moveUnfinished).toBe("Preise");
    expect(r.files.has("Preise/Lidl.md")).toBe(true);
  });
});

describe("while the mark is set", () => {
  it("a fetch is refused and the user is told once on their own tap; an automatic try says nothing", async () => {
    const say = vi.fn();
    const shoppingText = vi.fn(async () => "# List\n");
    const fetcher = new PriceFetcher({
      shoppingText,
      enabled: () => true,
      storesText: async () => "",
      catalogs: { readTexts: async () => ({}), readOld: async () => [], update: async () => "written" } as never,
      confirmation: { load: () => true, save: () => undefined },
      moveOpen: () => true,
      say,
    });
    await fetcher.run({ auto: true });
    expect(say).not.toHaveBeenCalled();
    await fetcher.run();
    expect(say).toHaveBeenCalledTimes(1);
    expect(shoppingText).not.toHaveBeenCalled();
  });
});

describe("receipts (step 5 of ADR 0015)", () => {
  const note = (extra = "") =>
    extra.startsWith("original")
      ? `${MARKER_HEAD.replace(/---\n$/, `${extra}---\n`)}\n# REWE\n`
      : `${MARKER_HEAD}\n${extra}# REWE\n`;
  const BON = { "Privat/Kassenbons/2026/rewe.md": note() };

  it("plans the marked receipts of the old place, never a note that only lies there, and pins nothing before the move", async () => {
    const r = move({ ...OLD, ...BON, "Privat/Kassenbons/2026/fremd.md": "no marker", "Privat/Notiz.md": "x" });
    const plan = await r.mover.plan();
    const item = plan.items.find((m) => m.kind === "receipts")!;
    expect(item.from).toBe("Privat/Kassenbons");
    expect(item.to).toBe("Better Cooking/Privat/Kassenbons");
    expect(item.receipts).toEqual([
      { note: "Privat/Kassenbons/2026/rewe.md", noteTo: "Better Cooking/Privat/Kassenbons/2026/rewe.md" },
    ]);
    expect(r.save).not.toHaveBeenCalled();
  });

  it("moves the notes and the linked originals, keeps the year folder, then pins the folder", async () => {
    const r = move({
      ...OLD,
      "Privat/Kassenbons/2026/rewe.md": note('original: "[[Privat/Anhänge/rewe.pdf]]"\n'),
      "Privat/Kassenbons/2026/ohne.md": note(),
      "Privat/Anhänge/rewe.pdf": "pdf",
      "Privat/Anhänge/fremd.pdf": "not linked",
    });
    await r.mover.run(await r.mover.plan());
    const t = "Better Cooking/Privat";
    expect(r.v.files.has(`${t}/Kassenbons/2026/rewe.md`)).toBe(true);
    expect(r.v.files.has(`${t}/Kassenbons/2026/ohne.md`)).toBe(true);
    expect(r.v.files.has(`${t}/Anhänge/rewe.pdf`)).toBe(true);
    expect(r.v.files.has("Privat/Anhänge/fremd.pdf")).toBe(true);
    expect(r.fields).toEqual([[`${t}/Kassenbons/2026/rewe.md`, { original: `[[${t}/Anhänge/rewe.pdf]]` }]]);
    expect(r.plugin.settings.receiptsFolder).toBe(`${t}/Kassenbons`);
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("a receipt as the only old evidence is a move, so the command is never stuck on 'nothing to move' with the notice coming back", async () => {
    const r = move(
      { "Better Cooking/Shopping list.md": LIST, ...BON },
      { settings: { shoppingList: "Better Cooking/Shopping list.md" } },
    );
    const plan = await r.mover.plan();
    expect(plan.items.map((m) => m.kind)).toEqual(["receipts"]);
    await r.mover.run(plan);
    expect(r.v.files.has("Better Cooking/Privat/Kassenbons/2026/rewe.md")).toBe(true);
    expect((await r.mover.plan()).items).toEqual([]);
  });

  it("pins nothing when nothing is marked, and nothing when a receipt could not move", async () => {
    const none = move({ ...OLD, "Privat/Notiz.md": "no marker" });
    await none.mover.run(await none.mover.plan());
    expect(none.plugin.settings.receiptsFolder).toBe("");
    const taken = move({ ...OLD, ...BON, "Better Cooking/Privat/Kassenbons/2026/rewe.md": note("# other\n") });
    const plan = await taken.mover.plan();
    expect(plan.items.find((m) => m.kind === "receipts")?.collision).toBe("exists");
    await taken.mover.run(plan);
    expect(taken.plugin.settings.receiptsFolder).toBe("");
    expect(taken.v.files.has("Privat/Kassenbons/2026/rewe.md")).toBe(true);
  });

  it("moves the free receipts and does not pin while one stays blocked", async () => {
    const r = move({
      ...BON,
      "Privat/Kassenbons/2026/zwei.md": note(),
      "Better Cooking/Privat/Kassenbons/2026/zwei.md": note("# there\n"),
    });
    const plan = await r.mover.plan();
    expect(plan.items[0].blocked).toBe(1);
    await r.mover.run(plan);
    expect(r.v.files.has("Better Cooking/Privat/Kassenbons/2026/rewe.md")).toBe(true);
    expect(r.v.files.has("Privat/Kassenbons/2026/zwei.md")).toBe(true);
    expect(r.plugin.settings.receiptsFolder).toBe("");
  });

  it("a folder the user named is a source, and ends in the target once its receipts are there", async () => {
    const r = move({ "Mein/Bons/Jahr/2025/a.md": note() }, { settings: { receiptsFolder: "Mein/Bons" } });
    await r.mover.run(await r.mover.plan());
    expect(r.v.files.has("Better Cooking/Privat/Kassenbons/2025/a.md")).toBe(true);
    expect(r.plugin.settings.receiptsFolder).toBe("Better Cooking/Privat/Kassenbons");
  });

  it("a note that cannot be read is not a receipt: nothing is planned or pinned for it", async () => {
    const r = move({ ...OLD, ...BON });
    const cached = r.v.vault.cachedRead;
    r.v.vault.cachedRead = () => Promise.reject(new Error("no"));
    const plan = await r.mover.plan();
    expect(plan.items.some((m) => m.kind === "receipts")).toBe(false);
    r.v.vault.cachedRead = cached;
  });

  it("an interrupted receipt (note moved, original not) is finished by the second run", async () => {
    const t = "Better Cooking/Privat";
    const r = move({
      [`${t}/Kassenbons/2026/rewe.md`]: note('original: "[[Privat/Anhänge/rewe.pdf]]"\n'),
      "Privat/Anhänge/rewe.pdf": "pdf",
    });
    const plan = await r.mover.plan();
    expect(plan.items[0].receipts).toEqual([
      {
        note: `${t}/Kassenbons/2026/rewe.md`,
        original: { from: "Privat/Anhänge/rewe.pdf", to: `${t}/Anhänge/rewe.pdf` },
      },
    ]);
    await r.mover.run(plan);
    expect(r.v.files.has(`${t}/Anhänge/rewe.pdf`)).toBe(true);
  });
  it("moves receipts that lie inside the recipe folder before the folder moves, and pins only what really reached the target", async () => {
    const b = "Sammlung/Rezepte";
    const r = move(
      {
        [`${b}/einkaufsliste.md`]: LIST,
        [`${b}/Brot.md`]: "# Brot",
        [`${b}/Privat/Kassenbons/2026/rewe.md`]: note(`original: "[[${b}/Privat/Anhänge/rewe.pdf]]"\n`),
        [`${b}/Privat/Anhänge/rewe.pdf`]: "pdf",
      },
      { settings: { shoppingList: `${b}/einkaufsliste.md`, folder: b, folderAuto: false } },
    );
    const plan = await r.mover.plan();
    expect(plan.items[0].kind).toBe("receipts");
    expect(plan.items[0].to).toBe("Better Cooking/Privat/Kassenbons");
    const out = await r.mover.run(plan);
    const t = "Better Cooking/Privat";
    expect(r.v.files.has(`${t}/Kassenbons/2026/rewe.md`)).toBe(true);
    expect(r.v.files.has(`${t}/Anhänge/rewe.pdf`)).toBe(true);
    expect([...r.v.files.keys()].some((p) => p.startsWith("Better Cooking/Recipes/Privat"))).toBe(false);
    expect(r.v.files.has("Better Cooking/Recipes/Brot.md")).toBe(true);
    expect(out.moved).toBe(3);
    expect(r.plugin.settings.receiptsFolder).toBe(`${t}/Kassenbons`);
  });

  it("pins nothing when a receipt did not reach the target", async () => {
    const t = "Better Cooking/Privat/Kassenbons";
    const r = move({ "Privat/Kassenbons/2026/rewe.md": note() });
    const plan = await r.mover.plan();
    // The note vanishes between the plan and the run (another tool moved it).
    r.v.files.delete("Privat/Kassenbons/2026/rewe.md");
    const out = await r.mover.run(plan);
    expect(out.moved).toBe(0);
    expect(r.v.files.has(`${t}/2026/rewe.md`)).toBe(false);
    expect(r.plugin.settings.receiptsFolder).toBe("");
  });
});
