import { describe, expect, it, vi } from "vitest";
import {
  decidePaste,
  isGenericPastedName,
  isPasteKey,
  keyPasteOf,
  pastedFiles,
  pasteIsMine,
  pasteKind,
  pictureOf,
  QUICK_REFUSAL_MS,
  readClipboard,
} from "../src/receiptPaste";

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
  it("names a picture of an unknown type without an extension", () => {
    expect(pastedFiles({ files: [file("", 3, "image/gif")] })[0].name).toBe("pasted");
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
  it("opens the text for a text outside a field, takes a picture alone, and leaves text into a field to the field", () => {
    const text = (t: string) => ({ files: [file("image.png")], types: ["text/plain", "Files"], getData: () => t });
    expect(pasteKind(text("a b"), false)).toBe("text");
    expect(pasteKind(text("a b"), true)).toBe("none");
    expect(pasteKind(text("  "), false)).toBe("file");
    expect(pasteKind({ files: [file("image.png")], types: ["Files"] }, true)).toBe("file");
    expect(pasteKind({ files: [file("image.png")], types: ["Files"] }, false)).toBe("file");
    expect(pasteKind({ files: [], types: ["text/plain"], getData: () => "x" }, false)).toBe("text");
    expect(pasteKind({ files: [], types: [] }, false)).toBe("none");
    expect(pasteKind(null, false)).toBe("none");
  });
});

describe("reading the clipboard (the button Paste picture, the key fallback)", () => {
  const blob = (n: number, text = "") =>
    ({ size: n, arrayBuffer: async () => new ArrayBuffer(n), text: async () => text }) as unknown as Blob;
  const clip = (...items: string[][]) => ({
    read: async () => items.map((types) => ({ types, getType: async () => blob(4, "REWE 1,00") })),
  });
  const later = (ms: number, then: () => Promise<never>) => async () => {
    await new Promise((r) => setTimeout(r, ms));
    return then();
  };
  const reject = () => Promise.reject(new Error("NotAllowedError"));
  it("takes the one picture on the clipboard", async () => {
    const r = pictureOf(await readClipboard(clip(["text/plain", "image/png"])));
    expect(r !== "none" && r !== "refused" && r?.ok && r.file.name).toBe("pasted.png");
    expect(r !== "none" && r !== "refused" && r?.ok && r.file.size).toBe(4);
  });
  it("calls a read rejected at once, a denied permission or a missing read a refusal (no dialog was there)", async () => {
    expect(pictureOf(await readClipboard({ read: reject }))).toBe("refused");
    expect(pictureOf(await readClipboard({}))).toBe("refused");
    expect(pictureOf(await readClipboard(undefined))).toBe("refused");
    const denied = { query: async () => ({ state: "denied" }) };
    const read = vi.fn(async () => []);
    expect(pictureOf(await readClipboard({ read }, denied))).toBe("refused");
    expect(read).not.toHaveBeenCalled();
    const broken = { read: async () => [{ types: ["image/png"], getType: reject }] };
    expect(pictureOf(await readClipboard(broken))).toBe("refused");
  });
  it("calls a read rejected after a visible bubble a dismissal: nothing to do", async () => {
    const slow = { read: later(QUICK_REFUSAL_MS + 100, reject) };
    expect(pictureOf(await readClipboard(slow))).toBeUndefined();
    const granted = { query: async () => ({ state: "granted" }) };
    expect(pictureOf(await readClipboard(clip(["image/png"]), granted))).toMatchObject({ ok: true });
  });
  it("says none for a clipboard without a picture, and refuses several as a drop does", async () => {
    expect(pictureOf(await readClipboard(clip(["text/plain"])))).toBe("none");
    const many = pictureOf(await readClipboard(clip(["image/png"], ["image/png"])));
    expect(many !== "none" && many !== "refused" && many && !many.ok && many.message).toMatch(
      /one receipt at a time|nach dem anderen/,
    );
  });
  it("makes a text of a key paste the text field's, else the picture, else nothing", async () => {
    expect(keyPasteOf(await readClipboard(clip(["text/plain"])))).toEqual({ text: "REWE 1,00" });
    expect(keyPasteOf(await readClipboard(clip(["image/png"])))).toMatchObject({ choice: { ok: true } });
    expect(keyPasteOf(await readClipboard(clip(["text/html"])))).toBeUndefined();
    expect(keyPasteOf(await readClipboard({ read: reject }))).toBeUndefined();
  });
  it("reads text first for the key and the picture first for the button when one item holds both", async () => {
    const mixed = clip(["text/plain", "image/png"]);
    expect(keyPasteOf(await readClipboard(mixed))).toEqual({ text: "REWE 1,00" });
    expect(pictureOf(await readClipboard(mixed))).toMatchObject({ ok: true });
  });
});

describe("isPasteKey (#548)", () => {
  const key = (o: object) => ({ key: "v", code: "KeyV", ctrlKey: false, metaKey: false, altKey: false, ...o });
  it("is Ctrl+V or Cmd+V alone, in either case, not V alone, with both keys or with Alt", () => {
    expect(isPasteKey(key({ ctrlKey: true }))).toBe(true);
    expect(isPasteKey(key({ metaKey: true, key: "V" }))).toBe(true);
    expect(isPasteKey(key({}))).toBe(false);
    expect(isPasteKey(key({ ctrlKey: true, metaKey: true }))).toBe(false);
    expect(isPasteKey(key({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isPasteKey(key({ ctrlKey: true, key: "c", code: "KeyC" }))).toBe(false);
  });
  it("takes the physical key V where the layout's letter is not a Latin one, not where it is another Latin letter", () => {
    expect(isPasteKey(key({ ctrlKey: true, key: "м" }))).toBe(true);
    expect(isPasteKey(key({ metaKey: true, key: "м" }))).toBe(true);
    // Dvorak: the key at KeyV types another letter, and Ctrl+that is no paste.
    expect(isPasteKey(key({ ctrlKey: true, key: "k" }))).toBe(false);
    expect(isPasteKey(key({ ctrlKey: true, key: "м", code: "KeyC" }))).toBe(false);
  });
});

describe("pasteIsMine (#537)", () => {
  it("takes a paste from inside the page always, without asking whether the page is in front", () => {
    const front = vi.fn(() => false);
    expect(pasteIsMine("inside", front)).toBe(true);
    expect(front).not.toHaveBeenCalled();
  });
  it("takes one from around the page or from no element only while the page is in front", () => {
    for (const where of ["around", "bare"] as const) {
      expect(pasteIsMine(where, () => true)).toBe(true);
      expect(pasteIsMine(where, () => false)).toBe(false);
    }
  });
  it("never takes one from another element", () => {
    expect(pasteIsMine("elsewhere", () => true)).toBe(false);
  });
});

describe("isGenericPastedName and the picture first (#537)", () => {
  it("knows the names a paste gets for lack of its own", () => {
    for (const n of ["image.png", "pasted.jpg", "pasted", "Image.PNG"]) expect(isGenericPastedName(n)).toBe(true);
    for (const n of ["bon.png", "rewe.pdf", "image-2.png"]) expect(isGenericPastedName(n)).toBe(false);
  });
  it("prefers the picture over the text in the paste target only", () => {
    const dt = {
      files: [{ name: "a.png", size: 1, arrayBuffer: async () => new ArrayBuffer(1) }],
      types: ["text/plain", "Files"],
      getData: () => "https://x.org/a.png",
    };
    expect(pasteKind(dt, false)).toBe("text");
    expect(pasteKind(dt, false, true)).toBe("file");
  });
});
