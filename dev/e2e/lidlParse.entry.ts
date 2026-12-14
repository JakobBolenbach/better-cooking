// Page bundle of `pnpm e2e:lidl-read`: the plugin's PDF reader and the offers parser, plus the reader of a reference build (BASE_SRC) to compare with.
import { readPdfText } from "../../src/pdfText";
import { parseFlyer } from "../../src/chains/lidlRows";
import { readPdfText as baseRead } from "pdfTextBase";
import type { PdfReader, TextItem } from "../../src/chains/types";

const week = { from: "2026-12-14", until: "2026-12-19" };
const run = async (read: PdfReader, data: ArrayBuffer) => {
  const t0 = performance.now();
  const pages: TextItem[][] = await read(data);
  const readMs = performance.now() - t0;
  const t1 = performance.now();
  const rows = parseFlyer(pages, week);
  return {
    readMs,
    pairMs: performance.now() - t1,
    pages: pages.length,
    items: pages.reduce((a, p) => a + p.length, 0),
    rows,
  };
};
(window as unknown as Record<string, unknown>).bcLidl = {
  next: (data: ArrayBuffer) => run(readPdfText, data),
  base: (data: ArrayBuffer) => run(baseRead, data),
};
/** Where the time of one read goes: opening the document, then per page `getPage` and `getTextContent` (pdf.js of Obsidian, text only). */
(window as unknown as Record<string, unknown>).bcLidlSteps = async (
  data: ArrayBuffer,
  extra: Record<string, unknown> = {},
) => {
  const lib = (window as unknown as { pdfjsLib: any }).pdfjsLib;
  const t0 = performance.now();
  const task = lib.getDocument({
    data: new Uint8Array(data),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    ...extra,
  });
  const doc = await task.promise;
  const openMs = performance.now() - t0;
  let getPage = 0;
  let text = 0;
  const per: number[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const a = performance.now();
    const page = await doc.getPage(n);
    const b = performance.now();
    await page.getTextContent();
    const c = performance.now();
    getPage += b - a;
    text += c - b;
    per.push(Math.round(c - a));
    page.cleanup();
  }
  await doc.destroy();
  return { openMs: Math.round(openMs), getPageMs: Math.round(getPage), textMs: Math.round(text), per };
};
