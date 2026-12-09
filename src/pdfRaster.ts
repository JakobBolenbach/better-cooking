// The pages of a PDF without a readable text layer drawn as pictures through Obsidian's own pdf.js (`loadPdfJs`, no dependency of ours), for the AI route
// of ADR 0014. Only the size of each page is read first (`getViewport`), so a PDF that would need more than the strip budget is refused before anything is
// drawn. A page is then drawn band by band, when the strips are cut: one canvas holds one band (at most 1500 x 1200 px, far below the 16 megapixels that iOS
// allows a canvas), never a whole tall page. The document stays open until the strips are made and is destroyed in `close`. Fonts are loaded, and
// the system's fonts stand in for one the PDF does not embed (a text PDF drawn with no font would come out blank). Whether pdf.js can draw on Obsidian mobile
// is unverified: where it cannot, this returns undefined and the page says to take a screenshot or a photo. Checked in the real Obsidian (desktop) by `pnpm e2e`.
import { loadPdfJs } from "obsidian";
import { pdfParams, type PdfDocument, type PdfLib, type PdfPage } from "./pdfText";
import { MAX_CANVAS_PIXELS } from "./imageRaster";
import { MAX_STRIPS, type Raster } from "./receiptStrips";

/** A page is planned at up to twice its size in points (a receipt of 300 pt is read at 600 px, an A4 page at 1000 to 1190 px). */
const MAX_ZOOM = 2;

function rasterOfPage(page: PdfPage, release: () => void): Raster {
  const base = page.getViewport({ scale: 1 });
  return {
    width: Math.round(base.width * MAX_ZOOM),
    height: Math.round(base.height * MAX_ZOOM),
    async cut(top, height, outWidth, quality) {
      // `top` and `height` are in pixels of the planned size; the page is drawn at the size the strip is sent at.
      const k = outWidth / (base.width * MAX_ZOOM);
      const outHeight = Math.max(1, Math.round(height * k));
      if (outWidth * outHeight > MAX_CANVAS_PIXELS) return undefined;
      const canvas = createEl("canvas");
      canvas.width = Math.max(1, outWidth);
      canvas.height = outHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return undefined;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const scale = outWidth / base.width;
      await page.render({
        canvasContext: ctx,
        canvas,
        viewport: page.getViewport({ scale }),
        transform: [1, 0, 0, 1, 0, -Math.round(top * k)],
        background: "#ffffff",
      }).promise;
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      canvas.width = canvas.height = 0;
      return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
    },
    close: release,
  };
}

/** One raster per page (at most one more than the strip cap allows, so that a longer PDF is seen as too long); undefined when the PDF cannot be opened. */
export async function pdfRasters(data: ArrayBuffer): Promise<Raster[] | undefined> {
  let doc: PdfDocument | undefined;
  let task: ReturnType<PdfLib["getDocument"]> | undefined;
  const done = () => (doc ? doc.destroy() : task?.destroy())?.catch(() => undefined);
  try {
    const lib = (await loadPdfJs()) as PdfLib;
    task = lib.getDocument(pdfParams(data, true));
    doc = await task.promise;
    const open = doc;
    const pages: PdfPage[] = [];
    for (let n = 1; n <= Math.min(open.numPages, MAX_STRIPS + 1); n++) pages.push(await open.getPage(n));
    if (!pages.length) {
      await done();
      return [];
    }
    // The document is destroyed when the last raster is closed (the rasters are closed together by `stripsOf`).
    let left = pages.length;
    return pages.map((p) =>
      rasterOfPage(p, () => {
        p.cleanup();
        if (--left === 0) void done();
      }),
    );
  } catch {
    await done();
    return undefined;
  }
}
