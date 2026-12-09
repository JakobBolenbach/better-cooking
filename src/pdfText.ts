// The text of a PDF through Obsidian's own pdf.js (`loadPdfJs`, no dependency of ours), page by page (issue #238, ADR 0012 "fetched prices", Lidl's flyer).
// The bytes live in memory only: the document is destroyed in a `finally`, whatever happens, and nothing is written (no vault, no cache, no file).
// Text items come out with a top-left origin (`y` grows downwards) and the font size as height. Images are not decoded, so a 70 MB flyer reads in seconds.
// Tested with a fake pdf.js in tests/pdfText.test.ts; the real one in `pnpm e2e:lidl`.

import { loadPdfJs } from "obsidian";
import type { PdfReader, TextItem } from "./chains/types";

/** More pages or items than this are not read (the real flyer has about 80 pages and 7000 items). */
export const MAX_PAGES = 300;
export const MAX_ITEMS = 120_000;

interface PdfTextItem {
  str?: unknown;
  transform?: unknown;
  width?: unknown;
  height?: unknown;
  fontName?: unknown;
}
export interface PdfPage {
  view: number[];
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  /** Drawing (src/pdfRaster.ts). */
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: Record<string, unknown>): { promise: Promise<void> };
  cleanup(): void;
}
export interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}
export interface PdfLib {
  getDocument(params: Record<string, unknown>): { promise: Promise<PdfDocument>; destroy(): Promise<void> };
}

/**
 * The parameters of `getDocument` for these bytes: no script (`isEvalSupported` off) either way. For reading text, fonts are not loaded (nothing is drawn);
 * for drawing pages as pictures (src/pdfRaster.ts), fonts are loaded and the system's fonts may stand in for a font the PDF does not embed.
 */
export const pdfParams = (data: ArrayBuffer, draw = false): Record<string, unknown> => ({
  data: new Uint8Array(data),
  isEvalSupported: false,
  ...(draw ? {} : { disableFontFace: true, useSystemFonts: false }),
});

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** One text item of a page, or undefined for an empty one or a marker without text. */
function itemOf(raw: PdfTextItem, page: number, pageHeight: number): TextItem | undefined {
  if (typeof raw.str !== "string" || raw.str.trim() === "" || !Array.isArray(raw.transform)) return undefined;
  const t = raw.transform as unknown[];
  return {
    str: raw.str,
    x: Math.round(num(t[4]) * 10) / 10,
    y: Math.round((pageHeight - num(t[5])) * 10) / 10,
    width: Math.round(num(raw.width) * 10) / 10,
    height: Math.round(Math.abs(num(t[3]) || num(raw.height)) * 10) / 10,
    fontName: typeof raw.fontName === "string" ? raw.fontName : "",
    page,
  };
}

/** The reader with its own caps; a receipt asks for one page and one item more than it allows and refuses what comes back over the limit (ADR 0014). */
export const pdfReaderWith =
  (maxPages: number, maxItems: number): PdfReader =>
  async (data) => {
    const lib = (await loadPdfJs()) as PdfLib;
    const task = lib.getDocument(pdfParams(data));
    let doc: PdfDocument | undefined;
    try {
      doc = await task.promise;
      const pages: TextItem[][] = [];
      let total = 0;
      for (let n = 1; n <= Math.min(doc.numPages, maxPages) && total <= maxItems; n++) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const top = num(page.view[3]);
        const items = content.items.map((i) => itemOf(i, n, top)).filter((i): i is TextItem => !!i);
        page.cleanup();
        total += items.length;
        pages.push(items);
      }
      return pages;
    } finally {
      await (doc ? doc.destroy() : task.destroy()).catch(() => undefined);
    }
  };

/** The text items of every page of the PDF. The document is destroyed before this returns or throws. */
export const readPdfText: PdfReader = pdfReaderWith(MAX_PAGES, MAX_ITEMS);
