// Which notes carry the receipt marker (ADR 0014): the head of the file is read, an unread note counts as marked for a decision, and the layout follows.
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

import { ReceiptMarkers } from "../src/receiptMarkers";
import { MARKER_HEAD } from "../src/receiptNote";
import { LIST, layoutSetup } from "./layoutHarness";
import { fakeVault } from "./vaultFake";

const BON = `${MARKER_HEAD}\n# REWE 2026-12-04\n`;

describe("receipt markers", () => {
  it("counts a note whose head is not read yet as marked, then reads it", async () => {
    const v = fakeVault({ "Privat/Kassenbons/2026/a.md": BON });
    const changed = vi.fn();
    const m = new ReceiptMarkers(v.vault as never, changed);
    expect(m.state(["Privat/Kassenbons"])).toEqual({ marked: false, unread: true });
    expect(m.holds("Privat/Kassenbons")).toBe(true);
    await m.settle(["Privat/Kassenbons"]);
    expect(m.state(["Privat/Kassenbons"])).toEqual({ marked: true, unread: false });
    expect(changed).toHaveBeenCalled();
  });

  it("gives no evidence for a folder called Privat/Kassenbons whose notes carry no marker", async () => {
    const v = fakeVault({
      "Privat/Kassenbons/mine.md": "# My own list\n",
      "Privat/Kassenbons/b.md": "---\nx: 1\n---\n",
    });
    const m = new ReceiptMarkers(v.vault as never);
    await m.settle(["Privat/Kassenbons"]);
    expect(m.state(["Privat/Kassenbons"])).toEqual({ marked: false, unread: false });
    expect(m.holds("Privat/Kassenbons")).toBe(false);
  });

  it("stops at the first marked note of a folder and reads no more", async () => {
    const read: string[] = [];
    const v = fakeVault({ "Privat/Kassenbons/a.md": BON, "Privat/Kassenbons/b.md": BON });
    const cached = v.vault.cachedRead;
    v.vault.cachedRead = async (f) => (read.push(f.path), cached(f));
    const m = new ReceiptMarkers(v.vault as never);
    await m.settle(["Privat/Kassenbons"]);
    expect(read).toHaveLength(1);
  });

  it("reads a note again after it changed", async () => {
    const v = fakeVault({ "Privat/Kassenbons/a.md": "# plain\n" });
    const m = new ReceiptMarkers(v.vault as never);
    await m.settle(["Privat/Kassenbons"]);
    expect(m.holds("Privat/Kassenbons")).toBe(false);
    v.texts.set("Privat/Kassenbons/a.md", BON);
    v.files.get("Privat/Kassenbons/a.md")!.stat.mtime = 2;
    expect(m.state(["Privat/Kassenbons"])).toEqual({ marked: false, unread: true });
    await m.settle(["Privat/Kassenbons"]);
    expect(m.state(["Privat/Kassenbons"])).toEqual({ marked: true, unread: false });
  });

  it("finds a folder in another spelling and a folder that does not exist costs nothing", async () => {
    const v = fakeVault({ "privat/kassenbons/a.md": BON });
    const m = new ReceiptMarkers(v.vault as never);
    expect(m.state(["Privat/Kassenbons"]).unread).toBe(true);
    expect(m.state(["Nowhere"])).toEqual({ marked: false, unread: false });
    expect(m.inEvidence("Privat/Kassenbons/2026/x.md")).toBe(true);
    expect(m.inEvidence("Better Cooking/Privat/Kassenbons/x.md")).toBe(false);
  });
});

describe("the layout evidence of ADR 0015 candidate (d)", () => {
  it("a marked receipt in the top-level Privat/Kassenbons makes the layout old although Better Cooking exists", async () => {
    const r = layoutSetup({ "Better Cooking/Stores.md": "", "Privat/Kassenbons/2026/a.md": BON });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
  });

  it("an unread note in that place counts as marked: old before the read, and old after it when it is marked", async () => {
    const r = layoutSetup({ "Better Cooking/Stores.md": "", "Private/Receipts/a.md": BON });
    expect(r.lists.layout.current()).toBe("old");
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
  });

  it("a note without the marker in that place gives no evidence once its head is read", async () => {
    const r = layoutSetup({ "Better Cooking/Stores.md": "", "Privat/Kassenbons/own.md": "# my own\n" });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("receipts only in the tree's place are no evidence for the old layout", async () => {
    const r = layoutSetup({
      "Better Cooking/Privat/Kassenbons/2026/a.md": BON,
      "Better Cooking/Shopping list.md": LIST,
    });
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("tree");
  });

  it("a new marked receipt at the top level, created while the plugin runs, turns the layout", async () => {
    const r = layoutSetup({ "Better Cooking/Stores.md": "" });
    expect(r.lists.layout.current()).toBe("tree");
    await r.vault.create("Privat/Kassenbons/2026/new.md", BON);
    r.folders.add("Privat");
    r.folders.add("Privat/Kassenbons");
    r.folders.add("Privat/Kassenbons/2026");
    r.lists.vaultEvent("other", "Privat/Kassenbons/2026/new.md");
    await r.lists.settle();
    expect(r.lists.layout.current()).toBe("old");
  });
});
