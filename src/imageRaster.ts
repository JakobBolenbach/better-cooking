// The pixel side of the strips (ADR 0014, route 2): a picture decoded in the browser's own engine, and a band of it drawn to a canvas and made a JPEG.
// Everything stays in memory; nothing is written. The plan and the caps are in src/receiptStrips.ts (pure); this file needs a browser (canvas), so it is
// checked in the real Obsidian by `pnpm e2e` and not in the unit tests. The size is read from the header first (no pixels held, src/qrPixels.ts), a picture
// over the pixel cap is refused without being decoded, and a picture wider than the strip width is decoded with a resize request to that width, so a browser
// that honours it never holds the full-size bitmap of a 48 megapixel photo (an engine may decode in full size first and scale afterwards; not measured on a
// phone). HEIC decodes only where the platform does (Safari, iOS); elsewhere the size cannot be read and the page says so.
import { sizeOf } from "./qrPixels";
import { chooseWidth, type Raster } from "./receiptStrips";

/** A picture of more pixels than this is not decoded at all (a 100 megapixel bitmap needs 400 MB of memory). */
export const MAX_SOURCE_PIXELS = 100_000_000;
/** The most pixels one canvas holds (iOS Safari limits a canvas to 16 megapixels; the same cap is used everywhere). */
export const MAX_CANVAS_PIXELS = 16_000_000;

type Drawable = CanvasImageSource & { width: number; height: number };

/** A raster that cuts bands out of `source`; `release` frees what the source holds. */
export function rasterOf(source: Drawable, release: () => void): Raster {
  return {
    width: source.width,
    height: source.height,
    async cut(top, height, outWidth, quality) {
      const outHeight = Math.max(1, Math.round((height * outWidth) / source.width));
      if (outWidth * outHeight > MAX_CANVAS_PIXELS) return undefined;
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

/** The picture in `data` as one raster; undefined when the platform cannot decode it, or it is too large (then nothing was decoded). The orientation of a photo is applied. */
export async function imageRasters(data: ArrayBuffer, mime: string): Promise<Raster[] | undefined> {
  const blob = new Blob([data], { type: mime });
  const size = await sizeOf(blob);
  if (!size || size.width * size.height > MAX_SOURCE_PIXELS) return undefined;
  try {
    const width = chooseWidth(size.width, size.height);
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: "from-image",
      ...(width < size.width ? { resizeWidth: width, resizeQuality: "high" as const } : {}),
    });
    if (bitmap.width * bitmap.height > MAX_CANVAS_PIXELS * 2) {
      bitmap.close();
      return undefined;
    }
    return [rasterOf(bitmap, () => bitmap.close())];
  } catch {
    return undefined;
  }
}
