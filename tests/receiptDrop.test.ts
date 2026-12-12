import { describe, expect, it } from "vitest";
import { decideDrop, dragHasFiles, pickedOf } from "../src/receiptDrop";
import type { PickedFile } from "../src/ui/receiptsUi";

const file = (name: string, size = 10) => ({ name, size, arrayBuffer: async () => new ArrayBuffer(size) });
const vault = (name: string): PickedFile => ({ name, size: 3, read: async () => new ArrayBuffer(3) });

describe("a receipt file dropped onto the page", () => {
  it("takes the one file, its bytes not read yet", async () => {
    let read = 0;
    const f = { name: "bon.pdf", size: 5, arrayBuffer: async () => (read++, new ArrayBuffer(5)) };
    const r = decideDrop([f], []);
    expect(r.ok && r.files[0].name).toBe("bon.pdf");
    expect(r.ok && r.files[0].size).toBe(5);
    expect(read).toBe(0);
    if (r.ok) expect((await r.files[0].read()).byteLength).toBe(5);
  });
  it("is the same picked file as pickedOf makes", () => {
    expect(pickedOf(file("a.png", 4))).toMatchObject({ name: "a.png", size: 4 });
  });
  it("takes several files, from the system or from the vault, in their order and with no byte read", () => {
    const many = decideDrop([file("a.pdf"), file("b.png"), file("c.pdf")], []);
    expect(many.ok && many.files.map((f) => f.name)).toEqual(["a.pdf", "b.png", "c.pdf"]);
    const vaultMany = decideDrop(undefined, [vault("a.pdf"), vault("b.pdf")]);
    expect(vaultMany.ok && vaultMany.files).toHaveLength(2);
  });
  it("says so for none", () => {
    expect(decideDrop([], []).ok).toBe(false);
    expect(decideDrop(undefined, []).ok).toBe(false);
  });
  it("leaves vault files that are no receipt files out of several and refuses a drop of such files alone", () => {
    const mixed = decideDrop(undefined, [vault("a.pdf"), vault("note.md"), vault("b.JPG")]);
    expect(mixed.ok && mixed.files.map((f) => f.name)).toEqual(["a.pdf", "b.JPG"]);
    expect(decideDrop(undefined, [vault("x.md"), vault("y.canvas")]).ok).toBe(false);
  });
  it("prefers the files of the system to the vault files", () => {
    const r = decideDrop([file("bon.pdf")], [vault("a.pdf"), vault("b.pdf")]);
    expect(r.ok && r.files.map((f) => f.name)).toEqual(["bon.pdf"]);
  });
  it("takes one vault file, and refuses one with another extension before it is read", () => {
    expect(decideDrop(undefined, [vault("Scan.PDF")]).ok).toBe(true);
    const md = decideDrop(undefined, [vault("note.md")]);
    expect(!md.ok && md.message).toMatch(/neither a PDF nor a picture|weder ein PDF/);
  });
  it("sees a file drag by its types", () => {
    expect(dragHasFiles({ types: ["Files"] })).toBe(true);
    expect(dragHasFiles({ types: ["text/plain"] })).toBe(false);
    expect(dragHasFiles(null)).toBe(false);
  });
});
