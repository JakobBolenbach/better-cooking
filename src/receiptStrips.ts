// Cutting a picture of a receipt into strips for the user's own AI (ADR 0014, route 2): the plan (where to cut), the caps and the order of work.
// A tall image is cut into overlapping strips in memory; nothing is written. The pixel work (decoding, drawing, JPEG) is given in as a `Raster`
// (src/imageRaster.ts and src/pdfRaster.ts in Obsidian, a fake in tests), so this file is pure. Tested in tests/receiptStrips.test.ts.
//
// Pixel size, chosen against the providers' documentation of 09.12.2026: a strip is 1200 px high and as wide as the 8-strip budget allows, from 1000
// up to 1500 px (never more than the picture has). Anthropic scales an image down above 1568 px on the long edge or above 1568 visual tokens of
// 28 x 28 px (4784 on 4.7 and later models): a strip of 1000 x 1200 is 1548 tokens and is read as sent, a wider one is scaled down by Anthropic
// to its token limit, which costs no more tokens. OpenAI (detail "high") fits 2048 x 2048 and scales the short side to 768 px, so a wider strip costs
// the same; Gemini cuts into 768 px tiles at 258 tokens each (about 4 tiles up to 1500 x 1200). A wide strip only costs more bytes, which the caps
// count. The overlap of 100 px repeats about three lines at the cut. The longest known image (1000 x 7900 px) makes exactly 8 strips.

export const MAX_STRIPS = 8;
export const MAX_STRIP_BYTES = 4_000_000;
export const MAX_REQUEST_BYTES = 12_000_000;
/** The narrowest and the widest strip: a picture is made as wide as the strip budget allows, between these (and never wider than it is). */
export const STRIP_WIDTH = 1000;
export const STRIP_WIDTH_MAX = 1500;
export const STRIP_HEIGHT = 1200;
export const STRIP_OVERLAP = 100;
/** JPEG quality of a strip; a strip over the byte cap is made once more with the lower one. */
const QUALITY = [0.9, 0.7];

/** One piece of the picture as JPEG bytes. */
export interface Strip {
  mime: "image/jpeg";
  data: Uint8Array;
}

/** A decoded picture (an image, or one page of a PDF) that can hand out a band of itself. */
export interface Raster {
  width: number;
  height: number;
  /** The band from `top` (in pixels of this raster) of `height` pixels, scaled to `outWidth` wide, as JPEG; undefined when the platform cannot make one. */
  cut(top: number, height: number, outWidth: number, quality: number): Promise<Uint8Array | undefined>;
  close(): void;
}

export type StripFailure = "decode" | "tooTall" | "tooBig" | "empty";
export type StripsResult = { ok: true; strips: Strip[] } | { ok: false; reason: StripFailure };

export interface Band {
  /** Top and height in pixels of the source. */
  top: number;
  height: number;
}

/**
 * The width a picture of `width` x `height` is sent at: the widest from STRIP_WIDTH_MAX down to STRIP_WIDTH (in steps of 100 px) that still makes at most
 * MAX_STRIPS strips, else STRIP_WIDTH (the picture is then refused as too tall). Never wider than the picture itself (a small picture is not enlarged).
 */
export function chooseWidth(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return 0;
  for (let w = STRIP_WIDTH_MAX; w > STRIP_WIDTH; w -= 100) {
    const out = Math.min(width, w);
    if (planBands(width, height, out).length <= MAX_STRIPS) return out;
  }
  return Math.min(width, STRIP_WIDTH);
}

/** The bands of a picture of `width` x `height` pixels, top to bottom, each STRIP_HEIGHT high after scaling to `outWidth`, overlapping by STRIP_OVERLAP. */
export function planBands(width: number, height: number, outWidth = chooseWidth(width, height)): Band[] {
  if (!(width > 0 && height > 0 && outWidth > 0)) return [];
  const k = Math.min(1, outWidth / width);
  const band = STRIP_HEIGHT / k;
  const step = (STRIP_HEIGHT - STRIP_OVERLAP) / k;
  const bands: Band[] = [];
  for (let top = 0; ; top += step) {
    const t = Math.round(top);
    const h = Math.min(Math.round(band), height - t);
    if (h > 0) bands.push({ top: t, height: h });
    if (top + band >= height) break;
  }
  return bands;
}

/** The strips of every picture in order, within the caps; a failure names the cap that was hit. Every raster is closed at the end. */
export async function stripsOf(rasters: Raster[], requestBytes = MAX_REQUEST_BYTES): Promise<StripsResult> {
  try {
    const plan = rasters.map((r) => planBands(r.width, r.height));
    const count = plan.reduce((n, b) => n + b.length, 0);
    if (!count) return { ok: false, reason: "empty" };
    if (count > MAX_STRIPS) return { ok: false, reason: "tooTall" };
    const strips: Strip[] = [];
    let total = 0;
    for (const [i, r] of rasters.entries()) {
      for (const b of plan[i]) {
        const data = await cutOne(r, b);
        if (!data) return { ok: false, reason: "decode" };
        if (data.length > MAX_STRIP_BYTES) return { ok: false, reason: "tooBig" };
        total += data.length;
        if (total > requestBytes) return { ok: false, reason: "tooBig" };
        strips.push({ mime: "image/jpeg", data });
      }
    }
    return { ok: true, strips };
  } finally {
    for (const r of rasters) r.close();
  }
}

async function cutOne(r: Raster, b: Band): Promise<Uint8Array | undefined> {
  const width = chooseWidth(r.width, r.height);
  let data: Uint8Array | undefined;
  for (const q of QUALITY) {
    data = await r.cut(b.top, b.height, width, q);
    if (!data || data.length <= MAX_STRIP_BYTES) break;
  }
  return data;
}

/** The caps once more on strips that are given in (what goes into a request): count, size of each, size of all. */
export function withinCaps(strips: Strip[], requestBytes = MAX_REQUEST_BYTES): boolean {
  return (
    strips.length > 0 &&
    strips.length <= MAX_STRIPS &&
    strips.every((s) => s.data.length <= MAX_STRIP_BYTES) &&
    strips.reduce((n, s) => n + s.data.length, 0) <= requestBytes
  );
}
