import { describe, expect, it } from "vitest";
import { clipboardPicture, decidePaste, pastedFiles, pasteIsFile } from "../src/receiptPaste";

const file = (name: string, size = 6, type = "image/png") => ({
  name,
  size,
  type,
  arrayBuffer: async () => new ArrayBuffer(size),
});

describe("a picture pasted onto the import step", () => {
  it("takes the one file like a dropped one, its bytes not read yet", async () => {
    let read = 0;
    const f = { name: "image.png", size: 5, arrayBuffer: async () => (read++, new ArrayBuffer(5)) };
    const r = decidePaste({ files: [f] });
    expect(r.ok && r.file.name).toBe("image.png");
    expect(read).toBe(0);
    if (r.ok) expect((await r.file.read()).byteLength).toBe(5);
  });
  it("names a picture without a name by its type", () => {
    expect(pastedFiles({ files: [file("", 3, "image/jpeg")] })[0].name).toBe("pasted.jpg");
    expect(pastedFiles({ files: [file("shot", 3, "image/webp")] })[0].name).toBe("shot.webp");
    expect(pastedFiles({ files: [file("a.png")] })[0].name).toBe("a.png");
  });
  it("finds a picture that is listed only as an item", () => {
    const items = [
      { kind: "string", getAsFile: () => null },
      { kind: "file", getAsFile: () => file("image.png") },
    ];
    expect(pastedFiles({ items }).map((f) => f.name)).toEqual(["image.png"]);
  });
  it("gives the message of the drop for more than one picture and for none", () => {
    const many = decidePaste({ files: [file("a.png"), file("b.png")] });
    expect(!many.ok && many.message).toMatch(/one receipt at a time|nach dem anderen/);
    expect(decidePaste({ files: [] }).ok).toBe(false);
  });
  it("is ours when it carries a file, but text into a field stays the field's", () => {
    const both = { files: [file("image.png")], types: ["text/plain", "Files"] };
    expect(pasteIsFile(both, false)).toBe(true);
    expect(pasteIsFile(both, true)).toBe(false);
    expect(pasteIsFile({ files: [file("image.png")], types: ["Files"] }, true)).toBe(true);
    expect(pasteIsFile({ files: [], types: ["text/plain"] }, false)).toBe(false);
    expect(pasteIsFile(null, false)).toBe(false);
  });
});

describe("the button Paste picture", () => {
  const blob = (n: number) => ({ size: n, arrayBuffer: async () => new ArrayBuffer(n) }) as unknown as Blob;
  const clip = (...items: string[][]) => ({
    read: async () => items.map((types) => ({ types, getType: async () => blob(4) })),
  });
  it("takes the one picture on the clipboard", async () => {
    const r = await clipboardPicture(clip(["text/plain", "image/png"]));
    expect(r.ok && r.file.name).toBe("pasted.png");
    expect(r.ok && r.file.size).toBe(4);
  });
  it("says what to do when there is no picture, several, or the platform does not allow it", async () => {
    const none = await clipboardPicture(clip(["text/plain"]));
    expect(!none.ok && none.message).toMatch(/no picture on the clipboard|kein Bild/);
    const many = await clipboardPicture(clip(["image/png"], ["image/png"]));
    expect(!many.ok && many.message).toMatch(/one receipt at a time|nach dem anderen/);
    const unsupported = await clipboardPicture({});
    expect(!unsupported.ok && unsupported.message).toMatch(/does not let|lässt/);
    const denied = await clipboardPicture({ read: async () => Promise.reject(new Error("NotAllowedError")) });
    expect(!denied.ok && denied.message).toMatch(/does not let|lässt/);
  });
});
