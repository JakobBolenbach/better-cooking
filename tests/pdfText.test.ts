import { beforeEach, describe, expect, it, vi } from "vitest";

const lib = { getDocument: vi.fn() };
vi.mock("obsidian", () => ({ loadPdfJs: vi.fn(async () => lib) }));

import { MAX_PAGES, pdfReaderWith, readPdfText } from "../src/pdfText";

interface FakeItem {
  str?: unknown;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
}
const item = (str: string, x: number, ty: number, size: number, fontName = "g_d0_f1"): FakeItem => ({
  str,
  transform: [size, 0, 0, size, x, ty],
  width: str.length * 4,
  height: size,
  fontName,
});

function fakeDoc(pages: FakeItem[][], over: { failPage?: number } = {}) {
  const destroyed: string[] = [];
  const doc = {
    numPages: pages.length,
    getPage: async (n: number) => ({
      view: [0, 0, 467.7, 793.7],
      getTextContent: async () => {
        if (over.failPage === n) throw new Error("broken page");
        return { items: pages[n - 1] };
      },
      cleanup: () => undefined,
    }),
    destroy: async () => void destroyed.push("doc"),
  };
  const params: Record<string, unknown>[] = [];
  lib.getDocument.mockImplementation((p: Record<string, unknown>) => {
    params.push(p);
    return { promise: Promise.resolve(doc), destroy: async () => void destroyed.push("task") };
  });
  return { destroyed, params, doc };
}

beforeEach(() => lib.getDocument.mockReset());

describe("readPdfText", () => {
  it("gives the text items of every page with a top-left origin, font size and font, and drops empty ones and markers", async () => {
    const f = fakeDoc([
      [
        item("1.89*", 373, 503.7, 40, "g_d0_f71"),
        item("  ", 1, 1, 8),
        { transform: [1, 0, 0, 1, 0, 0] },
        item("Je 500 g", 321, 512.7, 8),
      ],
      [item("Seite 2", 14, 700, 10)],
    ]);
    const pages = await readPdfText(new ArrayBuffer(8));
    expect(pages).toHaveLength(2);
    expect(pages[0]).toEqual([
      { str: "1.89*", x: 373, y: 290, width: 20, height: 40, fontName: "g_d0_f71", page: 1 },
      { str: "Je 500 g", x: 321, y: 281, width: 32, height: 8, fontName: "g_d0_f1", page: 1 },
    ]);
    expect(pages[1][0]).toMatchObject({ page: 2, y: 93.7 });
    expect(f.destroyed).toEqual(["doc"]);
  });

  it("hands pdf.js the bytes without eval or system fonts, and nothing else", async () => {
    const f = fakeDoc([[item("x", 1, 1, 10)]]);
    const buf = new ArrayBuffer(8);
    await readPdfText(buf);
    expect(Object.keys(f.params[0]).sort()).toEqual(["data", "disableFontFace", "isEvalSupported", "useSystemFonts"]);
    expect(f.params[0]).toMatchObject({ isEvalSupported: false, useSystemFonts: false, disableFontFace: true });
    expect((f.params[0].data as Uint8Array).buffer).toBe(buf);
  });

  it("destroys the document when a page fails, and the task when the document cannot be opened", async () => {
    const f = fakeDoc([[item("x", 1, 1, 10)], [item("y", 1, 1, 10)]], { failPage: 2 });
    await expect(readPdfText(new ArrayBuffer(1))).rejects.toThrow("broken page");
    expect(f.destroyed).toEqual(["doc"]);
    const destroyed: string[] = [];
    lib.getDocument.mockImplementation(() => ({
      get promise() {
        return Promise.reject(new Error("not a pdf"));
      },
      destroy: async () => void destroyed.push("task"),
    }));
    await expect(readPdfText(new ArrayBuffer(1))).rejects.toThrow("not a pdf");
    expect(destroyed).toEqual(["task"]);
  });

  it("reads at most MAX_PAGES pages", async () => {
    fakeDoc(Array.from({ length: MAX_PAGES + 5 }, () => [item("x", 1, 1, 10)]));
    expect(await readPdfText(new ArrayBuffer(1))).toHaveLength(MAX_PAGES);
  });
});

describe("pdfReaderWith (the caps of a receipt, ADR 0014)", () => {
  it("stops after the given number of pages", async () => {
    const f = fakeDoc(Array.from({ length: 15 }, (_, i) => [item(`p${i + 1}`, 1, 1, 10)]));
    const pages = await pdfReaderWith(11, 5001)(new ArrayBuffer(8));
    expect(pages).toHaveLength(11);
    expect(f.destroyed).toEqual(["doc"]);
  });

  it("stops reading pages once the item cap is passed", async () => {
    fakeDoc(Array.from({ length: 5 }, () => [item("a", 1, 1, 10), item("b", 2, 1, 10), item("c", 3, 1, 10)]));
    const pages = await pdfReaderWith(11, 4)(new ArrayBuffer(8));
    expect(pages).toHaveLength(2);
  });
});
