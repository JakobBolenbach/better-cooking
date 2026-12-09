import { describe, expect, it } from "vitest";
import { dragHasFiles, pickDropped } from "../src/receiptDrop";

const file = (name: string, size = 10) => ({ name, size, arrayBuffer: async () => new ArrayBuffer(size) });

describe("a receipt file dropped onto the page", () => {
  it("takes the one file, its bytes not read yet", async () => {
    let read = 0;
    const f = { name: "bon.pdf", size: 5, arrayBuffer: async () => (read++, new ArrayBuffer(5)) };
    const r = pickDropped([f]);
    expect(r.ok && r.file.name).toBe("bon.pdf");
    expect(r.ok && r.file.size).toBe(5);
    expect(read).toBe(0);
    if (r.ok) expect((await r.file.read()).byteLength).toBe(5);
  });
  it("says so for more than one file and for none", () => {
    const many = pickDropped([file("a.pdf"), file("b.pdf")]);
    expect(!many.ok && many.message).toMatch(/one receipt at a time|nach dem anderen/);
    expect(pickDropped([]).ok).toBe(false);
    expect(pickDropped(undefined).ok).toBe(false);
  });
  it("sees a file drag by its types", () => {
    expect(dragHasFiles({ types: ["Files"] })).toBe(true);
    expect(dragHasFiles({ types: ["text/plain"] })).toBe(false);
    expect(dragHasFiles(null)).toBe(false);
  });
});
