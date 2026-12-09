// The browser side of reading a QR code from a picture (issue #413, ADR 0017): the picked file becomes a bitmap for `BarcodeDetector`
// and pixels (RGBA, at most 1600 px on the long side) for jsQR. Memory is kept down as far as the platform lets us: a large picture is
// decoded with a resize request, so a browser that honours it never holds the full-size bitmap. The request is not a guarantee (an
// engine may decode in full size first and scale afterwards, or ignore it); this is not measured on a phone, see the pull request.
// Nothing leaves the device and nothing is stored: the bitmap is closed afterwards. Needs a browser (canvas, createImageBitmap): the unit test runs it with stubs, src/qrRead.ts holds the logic and is tested.
// The real path (canvas, createImageBitmap) is checked by `pnpm e2e` in the real Obsidian with a generated code.
import { readQr, type DetectorClass, type Pixels, type QrRead, type Source } from "./qrRead";

/** The longest side of the pixels given to jsQR: larger pictures are scaled down (it gets slow and no better above this). */
export const MAX_SIDE = 1600;

/** What both kinds of canvas can do here. */
interface Context2d {
  drawImage: (image: ImageBitmap, x: number, y: number, w: number, h: number) => void;
  getImageData: (x: number, y: number, w: number, h: number) => Pixels;
}
interface Surface {
  getContext: (kind: "2d", o?: CanvasRenderingContext2DSettings) => Context2d | null;
}

function surface(w: number, h: number): Surface {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  // detached: `createEl` on a document would append the element to it, which a document refuses
  const c = activeDocument.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** The pixels of the bitmap at a share of the largest size (1: the longest side is at most MAX_SIDE). */
function pixelsOf(bitmap: ImageBitmap, scale: number): Pixels | null {
  const f = (Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height)) || 1) * scale;
  const w = Math.max(1, Math.round(bitmap.width * f));
  const h = Math.max(1, Math.round(bitmap.height * f));
  const ctx = surface(w, h).getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

/** The size of the picture as the browser reads it from the header (no pixels held); undefined if it cannot tell. */
export function sizeOf(file: Blob): Promise<{ width: number; height: number } | undefined> {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const end = (r?: { width: number; height: number }) => {
      img.onload = img.onerror = null;
      URL.revokeObjectURL(url);
      done(r);
    };
    img.onload = () => end({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => end();
    img.src = url;
  });
}

/**
 * The bitmap of the file. A picture larger than MAX_SIDE is decoded with a resize request to MAX_SIDE on the long side, which keeps a
 * photo of 48 MP (about 190 MB in full size) small where the browser honours it; where it does not, the peak is the full size and
 * `pixelsOf` still scales down what jsQR gets.
 */
async function bitmapOf(file: Blob): Promise<ImageBitmap> {
  const size = await sizeOf(file);
  if (!size || Math.max(size.width, size.height) <= MAX_SIDE) return createImageBitmap(file);
  // one side only: the other follows with the same proportions, whichever way a rotation mark turns the picture
  const resize = size.width >= size.height ? { resizeWidth: MAX_SIDE } : { resizeHeight: MAX_SIDE };
  return createImageBitmap(file, { ...resize, resizeQuality: "medium" });
}

/** The browser's detector class, if there is one. */
const detectorClass = (): DetectorClass | undefined =>
  (activeWindow as { BarcodeDetector?: DetectorClass }).BarcodeDetector;

/** Reads the first QR code of a picked picture. A file the browser cannot decode as a picture ends as "failed". */
export async function readQrFromFile(file: Blob): Promise<QrRead> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await bitmapOf(file);
  } catch {
    return { ok: false, reason: "failed" };
  }
  try {
    const source: Source = { image: bitmap, pixels: (scale) => pixelsOf(bitmap, scale) };
    return await readQr(source, {
      detector: detectorClass(),
      jsqr: async () => (await import("jsqr")).default,
      pause: () => new Promise<void>((done) => window.setTimeout(done, 0)),
    });
  } finally {
    bitmap.close();
  }
}
