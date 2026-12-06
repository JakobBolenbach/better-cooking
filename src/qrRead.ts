// Reads a QR code out of a picture the user picked (issue #413, ADR 0017). Two ways, the same kind of result (a text):
// the browser's own `BarcodeDetector` where it exists and lists `qr_code`, otherwise (or when it finds nothing) jsQR (Apache-2.0).
// The picture is read in memory and decoded on the device; nothing is sent, stored or opened. jsQR sits in `main.js` but its code
// runs only on the first call (a dynamic import is kept lazy by esbuild's CommonJS wrapper, see the pull request of #413).
// The decoded text is untrusted data (ADR 0017 choice 6): cut to 2000 characters, line breaks and control characters removed,
// never opened or followed. This file is pure (the pixels come from src/qrPixels.ts), tested in tests/qrRead.test.ts.
import { plainLine } from "./lineEscape";

/** The longest text taken from a code (ADR 0017 choice 6); more than any loyalty card needs. */
export const MAX_QR_TEXT = 2000;

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** What the browser's detector gives back for a picture. */
export interface Detector {
  detect: (source: never) => Promise<{ rawValue?: string }[]>;
}
export interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
}

/** The picture in the two forms the readers want; `pixels` are made only when jsQR runs. */
export interface Source {
  /** What `BarcodeDetector.detect` takes (an ImageBitmap); absent where the browser cannot make one. */
  image?: unknown;
  /** The pixels at a size jsQR copes with, and at half of it; made on demand. */
  pixels: (scale: number) => Pixels | null;
}

export interface Readers {
  detector?: DetectorClass;
  /** jsQR, loaded when it is first needed. */
  jsqr: () => Promise<(data: Uint8ClampedArray, width: number, height: number) => { data: string } | null>;
}

export type QrRead = { ok: true; text: string } | { ok: false; reason: "none" | "failed" };

/** The text of a code, made safe: one line, no control or direction characters, at most MAX_QR_TEXT characters. */
export const cleanQrText = (raw: string): string => plainLine(raw).slice(0, MAX_QR_TEXT).trim();

async function withDetector(cls: DetectorClass, image: unknown): Promise<string | null> {
  const formats = (await cls.getSupportedFormats?.()) ?? ["qr_code"];
  if (!formats.includes("qr_code")) return null;
  const found = await new cls({ formats: ["qr_code"] }).detect(image as never);
  return found.map((f) => f.rawValue ?? "").find((v) => v) ?? null;
}

/** The text of the first QR code in the picture, or why there is none ("none": no code found; "failed": a reader broke). */
export async function readQr(source: Source, readers: Readers): Promise<QrRead> {
  let broke = false;
  if (readers.detector && source.image) {
    try {
      const text = await withDetector(readers.detector, source.image);
      if (text) return { ok: true, text: cleanQrText(text) };
    } catch {
      broke = true; // the picture or the detector failed; jsQR may still read it
    }
  }
  try {
    const jsQR = await readers.jsqr();
    for (const scale of [1, 0.5]) {
      const px = source.pixels(scale);
      if (!px) break;
      const hit = jsQR(px.data, px.width, px.height);
      if (hit?.data) return { ok: true, text: cleanQrText(hit.data) };
    }
    return broke ? { ok: false, reason: "failed" } : { ok: false, reason: "none" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
