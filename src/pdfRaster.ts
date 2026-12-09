// The pages of a PDF without a readable text layer drawn as pictures through Obsidian's own pdf.js (`loadPdfJs`, no dependency of ours), for the AI route
// of ADR 0014. Each page is drawn once, up to 1000 px wide (at most twice its size in points), into memory; the document is destroyed before this returns. Whether pdf.js can draw on Obsidian
// mobile is unverified: where it cannot, this returns undefined and the page says to take a screenshot or a photo. Checked in the real Obsidian
// (desktop) by `pnpm e2e`; the unit tests use a fake.
import { loadPdfJs } from "obsidian";
import { rasterOf } from "./imageRaster";
import { MAX_STRIPS, STRIP_WIDTH, type Raster } from "./receiptStrips";

interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: Record<string, unknown>): { promise: Promise<void> };
  cleanup(): void;
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}
interface PdfLib {
  getDocument(p: Record<string, unknown>): { promise: Promise<PdfDoc>; destroy(): Promise<void> };
}

/** One raster per page (at most one more than the strip cap allows, so that a longer PDF is seen as too long); undefined when a page cannot be drawn. */
export async function pdfRasters(data: ArrayBuffer): Promise<Raster[] | undefined> {
  const out: Raster[] = [];
  let doc: PdfDoc | undefined;
  let task: ReturnType<PdfLib["getDocument"]> | undefined;
  try {
    const lib = (await loadPdfJs()) as PdfLib;
    task = lib.getDocument({
      data: new Uint8Array(data),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
    });
    doc = await task.promise;
    for (let n = 1; n <= Math.min(doc.numPages, MAX_STRIPS + 1); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, STRIP_WIDTH / Math.max(1, base.width)) });
      const canvas = createEl("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport, background: "#ffffff" }).promise;
      page.cleanup();
      out.push(rasterOf(canvas, () => (canvas.width = canvas.height = 0)));
    }
    return out;
  } catch {
    out.forEach((r) => r.close());
    return undefined;
  } finally {
    await (doc ? doc.destroy() : task?.destroy())?.catch(() => undefined);
  }
}
