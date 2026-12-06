// The history reads the notes of every place of the set by the marker (ADR 0014 "Reading more than one place" and "Reading the marker and the fields for the
// readers"): both automatic places and the typed folder, never a note without the marker or a note outside the places, a flipped layout still shows its
// receipts, a receipt in two places once. Invented notes on the fake vault of the layout tests.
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

import { ReceiptHistoryService } from "../src/receiptHistoryService";
import { ReceiptsService } from "../src/receiptsService";
import { layoutSetup } from "./layoutHarness";

const note = (o: { chain?: string; date?: string; total?: string; marked?: boolean; dedup?: string } = {}) =>
  `---\n${o.marked === false ? "" : "better-cooking: receipt\n"}chain: ${o.chain ?? "REWE"}\ndate: ${o.date ?? "2026-03-05"}\ntotal: ${o.total ?? "10"}\ndedup: ${o.dedup ?? "d1"}\n---\n\n## Lines\n\n| Printed name | Total | Item |\n| --- | --- | --- |\n| Apfel | 3,16 | Apfel |\n`;

function setup(existing: Record<string, string>, o: Parameters<typeof layoutSetup>[1] = { newInstall: true }) {
  const r = layoutSetup(existing, o);
  const receipts = new ReceiptsService({
    app: r.plugin.app as never,
    noteLang: r.plugin.noteLang,
    settings: () => r.plugin.settings,
    lists: r.lists,
    stores: {
      read: async () => "",
      feedReceipt: async () => ({ added: 0, updated: 0, removed: 0, skipped: 0 }),
    },
  });
  return { ...r, receipts, history: new ReceiptHistoryService(receipts) };
}

describe("the notes the history reads", () => {
  it("takes both automatic places, in either language, and the typed folder, and nothing outside them", async () => {
    const s = setup(
      {
        "Better Cooking/Private/Receipts/2026/a.md": note({ dedup: "1" }),
        "Privat/Kassenbons/2026/b.md": note({ dedup: "2" }),
        "Mine/2026/c.md": note({ dedup: "3" }),
        "Elsewhere/2026/d.md": note({ dedup: "4" }),
      },
      { newInstall: true, settings: { receiptsFolder: "Mine" } },
    );
    const h = await s.history.heads();
    expect(h.receipts.map((r) => r.path).sort()).toEqual([
      "Better Cooking/Private/Receipts/2026/a.md",
      "Mine/2026/c.md",
      "Privat/Kassenbons/2026/b.md",
    ]);
  });

  it("never counts a note without the marker, also in the receipts folder", async () => {
    const s = setup({
      "Better Cooking/Private/Receipts/2026/a.md": note({ marked: false }),
      "Better Cooking/Private/Receipts/2026/b.md": note({ dedup: "2" }),
    });
    const h = await s.history.bodies();
    expect(h.receipts.map((r) => r.path)).toEqual(["Better Cooking/Private/Receipts/2026/b.md"]);
    expect(h.unreadable).toEqual([]);
  });

  it("shows receipts that lie only in the tree's place while the layout is old", async () => {
    const s = setup(
      { "Better Cooking/Privat/Kassenbons/2026/a.md": note(), "Notiz.md": "x" },
      { newInstall: false, lang: "de" },
    );
    expect((await s.history.heads()).receipts).toHaveLength(1);
  });

  it("counts a receipt that lies in two places once and names the second place", async () => {
    const s = setup({
      "Better Cooking/Private/Receipts/2026/a.md": note(),
      "Privat/Kassenbons/2026/a.md": note(),
    });
    const h = await s.history.heads();
    expect(h.receipts).toHaveLength(1);
    expect(h.twice).toEqual(["Privat/Kassenbons/2026/a.md"]);
  });

  it("reads each note once for both steps, and tells how far the second one is", async () => {
    const s = setup({ "Better Cooking/Private/Receipts/2026/a.md": note() });
    const read = vi.spyOn(s.plugin.app.vault, "cachedRead");
    await s.history.heads();
    const progress = vi.fn();
    const full = await s.history.bodies(progress);
    expect(full.receipts[0].lines).toHaveLength(1);
    expect(progress).toHaveBeenLastCalledWith(1, 1);
    const before = read.mock.calls.length;
    await s.history.bodies();
    await s.history.heads();
    expect(read.mock.calls.length).toBe(before);
  });

  it("shows the new values after a note changed, never a mix", async () => {
    const s = setup({ "Better Cooking/Private/Receipts/2026/a.md": note({ total: "10" }) });
    const seen = vi.fn();
    s.history.onChange(seen);
    expect((await s.history.bodies()).receipts[0].totalCents).toBe(1000);
    const file = s.receipts.index && s.receipts.placeFiles()[0];
    file.stat.mtime = 2;
    s.texts.set(file.path, note({ total: "12" }));
    s.receipts.index.changed(file, note({ total: "12" }));
    expect(seen).toHaveBeenCalled();
    const after = await s.history.heads();
    expect(after.receipts[0].totalCents).toBe(1200);
    expect((await s.history.bodies()).receipts[0].totalCents).toBe(1200);
  });

  it("stops reading when the page says its pass is no longer wanted", async () => {
    const files = Object.fromEntries(
      [1, 2, 3, 4].map((i) => [`Better Cooking/Private/Receipts/2026/n${i}.md`, note({ dedup: `d${i}` })]),
    );
    const s = setup(files);
    const read = vi.spyOn(s.plugin.app.vault, "cachedRead");
    let asked = 0;
    let wanted = true;
    const out = await s.history.bodies(undefined, () => wanted && ++asked <= 3);
    expect(out).toBeUndefined();
    expect(read.mock.calls.length).toBeLessThan(4);
    wanted = true;
    expect((await s.history.heads(undefined, () => wanted))?.receipts).toHaveLength(4);
  });

  it("does not run the marker check of the layout for a read of the history", async () => {
    const s = setup({ "Better Cooking/Private/Receipts/2026/a.md": note() });
    const settle = vi.spyOn(s.lists.receipts, "settle");
    await s.history.heads();
    await s.history.bodies();
    expect(settle).not.toHaveBeenCalled();
  });
});
