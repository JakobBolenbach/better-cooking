// The vault files Obsidian's explorer is dragging (app.dragManager.draggable, not in the public typings): only what is surely a vault file counts.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    extension: string;
    stat = { mtime: 1, size: 3 };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
    }
  }
  class FuzzySuggestModal {}
  class Notice {}
  return { TFile, FuzzySuggestModal, Notice };
});

import { TFile } from "obsidian";
import { draggedVaultFiles } from "../src/receiptPicker";

const app = (draggable: unknown, withManager = true) =>
  ({
    vault: { readBinary: async () => new ArrayBuffer(3) },
    ...(withManager ? { dragManager: { draggable } } : {}),
  }) as never;
const tf = (p: string) => new (TFile as unknown as new (p: string) => TFile)(p);

describe("draggedVaultFiles", () => {
  it("is empty without a drag manager, without a draggable and for a folder", () => {
    expect(draggedVaultFiles(app(null, false))).toEqual([]);
    expect(draggedVaultFiles(app(null))).toEqual([]);
    expect(draggedVaultFiles(app(undefined))).toEqual([]);
    expect(draggedVaultFiles(app({ type: "folder", file: tf("Dir") }))).toEqual([]);
  });
  it("is empty for a file that is no TFile", () => {
    expect(draggedVaultFiles(app({ type: "file", file: { name: "a.pdf" } }))).toEqual([]);
    expect(draggedVaultFiles(app({ type: "files", files: "nope" }))).toEqual([]);
  });
  it("gives the one file, and each file of several (a folder among them is left out)", async () => {
    const one = draggedVaultFiles(app({ type: "file", file: tf("Bons/a.pdf") }));
    expect(one.map((f) => f.name)).toEqual(["a.pdf"]);
    expect(one[0].size).toBe(3);
    expect((await one[0].read()).byteLength).toBe(3);
    const many = draggedVaultFiles(app({ type: "files", files: [tf("a.pdf"), { folder: 1 }, tf("b.png")] }));
    expect(many.map((f) => f.name)).toEqual(["a.pdf", "b.png"]);
  });
});
