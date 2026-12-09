// The pixel side of the strips (ADR 0014, route 2): a picture decoded in the browser's own engine, and a band of it drawn to a canvas and made a JPEG.
// Everything stays in memory; nothing is written. The plan and the caps are in src/receiptStrips.ts (pure); this file needs a browser (canvas), so it is
// checked in the real Obsidian by `pnpm e2e` and not in the unit tests. HEIC decodes only where the platform does (Safari, iOS); elsewhere the decode fails and
// the page says so.
import type { Raster } from "./receiptStrips";

/** A picture of more pixels than this is not decoded (a 100 megapixel bitmap needs 400 MB of memory). */
const MAX_PIXELS = 100_000_000;

type Drawable = CanvasImageSource & { width: number; height: number };

/** A raster that cuts bands out of `source`; `release` frees what the source holds. */
export function rasterOf(source: Drawable, release: () => void): Raster {
  return {
    width: source.width,
    height: source.height,
    async cut(top, height, outWidth, quality) {
      const outHeight = Math.max(1, Math.round((height * outWidth) / source.width));
      const canvas = createEl("canvas");
      canvas.width = Math.max(1, outWidth);
      canvas.height = outHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return undefined;
      // A transparent picture (a PNG) must not turn black as a JPEG.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, 0, top, source.width, height, 0, 0, canvas.width, outHeight);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      canvas.width = canvas.height = 0;
      return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
    },
    close: release,
  };
}

/** The picture in `data` as one raster; undefined when the platform cannot decode it (or it is too large). The orientation of a photo is applied. */
export async function imageRasters(data: ArrayBuffer, mime: string): Promise<Raster[] | undefined> {
  try {
    const bitmap = await createImageBitmap(new Blob([data], { type: mime }), { imageOrientation: "from-image" });
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      bitmap.close();
      return undefined;
    }
    return [rasterOf(bitmap, () => bitmap.close())];
  } catch {
    return undefined;
  }
}
