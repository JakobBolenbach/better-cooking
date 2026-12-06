// Reads a QR code out of a picture the user picked (issue #413, ADR 0017). Two ways, the same kind of result (a text):
// the browser's own `BarcodeDetector` where it exists and lists `qr_code`, otherwise (or when it finds nothing) jsQR (Apache-2.0).
// The picture is read in memory and decoded on the device; nothing is sent, stored or opened. jsQR sits in `main.js` but its code
// runs only on the first call (a dynamic import is kept lazy by esbuild's CommonJS wrapper, see the pull request of #413).
// The decoded text is untrusted data (ADR 0017 choice 6): never opened or followed. It is kept exactly as read (the code shown
// at the till must encrypt the same text); a text above 2000 characters is refused, not cut. What could act in a note is made
// harmless when the note is written (src/qrNumber.ts), not by changing the text. This file is pure (the pixels come from src/qrPixels.ts), tested in tests/qrRead.test.ts.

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

/**
 * jsQR's reader, always asked for one binarization ("dontInvert"). Its "onlyInvert" crashes in version 1.4.0 (it skips the inverted
 * binarization it then reads), and "attemptBoth" doubles the work of every run, so a light-on-dark code is read from inverted pixels.
 */
export type JsQr = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: { inversionAttempts: "dontInvert" },
) => { data: string; chunks?: Chunk[] } | null;

/** The parts of a jsQR result this reader looks at: a segment as the library decoded it. */
export interface Chunk {
  type: string;
  bytes?: number[];
  text?: string;
}

/**
 * jsQR turns a byte segment into text with `decodeURIComponent` and drops it silently (an empty text) when the bytes are not
 * UTF-8 (Latin-1 from a common generator default); a Kanji segment is Shift JIS. Neither can be shown at the till as the same
 * bytes, since the app encodes UTF-8. So such a code is refused with its own message, never read as a changed text.
 */
export function notUtf8(chunks: Chunk[] | undefined): boolean {
  return (chunks ?? []).some((c) => c.type === "kanji" || (c.type === "byte" && !!c.bytes?.length && !c.text));
}

/** The runs of jsQR in order: the usual dark-on-light first (full size, then half), light-on-dark last. A run is synchronous, so the page gets a breath between them. */
const PASSES = [
  { scale: 1, invert: false },
  { scale: 0.5, invert: false },
  { scale: 1, invert: true },
] as const;

/** The same picture with light and dark swapped (the colour channels only). */
function inverted(px: Pixels): Pixels {
  const data = new Uint8ClampedArray(px.data.length);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - px.data[i];
    data[i + 1] = 255 - px.data[i + 1];
    data[i + 2] = 255 - px.data[i + 2];
    data[i + 3] = px.data[i + 3];
  }
  return { data, width: px.width, height: px.height };
}

export interface Readers {
  detector?: DetectorClass;
  /** jsQR, loaded when it is first needed. */
  jsqr: () => Promise<JsQr>;
  /** A pause that lets the page draw (between two runs of jsQR); none: no pause. */
  pause?: () => Promise<void>;
}

export type QrRead =
  { ok: true; text: string } | { ok: false; reason: "none" | "failed" | "long" | "encoding" | "unchecked" };

/** The text of a code as read, only without spaces at its ends (the card dialog trims a number the same way). */
export const cleanQrText = (raw: string): string => raw.trim();

/** The result for a text read from a code: refused when it is longer than a card keeps. */
const found = (raw: string): QrRead => {
  const text = cleanQrText(raw);
  return text.length > MAX_QR_TEXT ? { ok: false, reason: "long" } : { ok: true, text };
};

async function withDetector(cls: DetectorClass, image: unknown): Promise<string | null> {
  const formats = (await cls.getSupportedFormats?.()) ?? ["qr_code"];
  if (!formats.includes("qr_code")) return null;
  const found = await new cls({ formats: ["qr_code"] }).detect(image as never);
  return found.map((f) => f.rawValue ?? "").find((v) => v) ?? null;
}

/** Whether a text has a character outside ASCII (its bytes at the till depend on the encoding of the code). */
const nonAscii = (text: string): boolean => text.split("").some((ch) => ch.charCodeAt(0) > 127);

/** The first jsQR result over the runs (dark on light at full and half size, light on dark), or null; a broken run throws. */
async function runJsqr(source: Source, readers: Readers): Promise<{ data: string; chunks?: Chunk[] } | null> {
  const jsQR = await readers.jsqr();
  const made = new Map<number, Pixels | null>();
  for (const [n, pass] of PASSES.entries()) {
    if (!made.has(pass.scale)) made.set(pass.scale, source.pixels(pass.scale));
    const base = made.get(pass.scale);
    if (!base) continue;
    const px = pass.invert ? inverted(base) : base;
    if (n) await readers.pause?.();
    const hit = jsQR(px.data, px.width, px.height, { inversionAttempts: "dontInvert" });
    if (hit && (notUtf8(hit.chunks) || hit.data)) return hit;
  }
  return null;
}

/**
 * The text of the first QR code in the picture, or why there is none ("none": no code found; "failed": a reader broke; "long",
 * "encoding": a code that cannot be kept exactly; "unchecked": the browser read a text with non-ASCII characters and jsQR could not
 * confirm from the segments that it is UTF-8). The browser's detector gives only a text, never the bytes: a Latin-1 code comes back
 * as the right text and would be drawn with other bytes. So a detector text with non-ASCII characters is taken only when jsQR
 * reads the same picture and its segments are UTF-8 (the text is then jsQR's); an ASCII text is the same bytes in any encoding.
 */
export async function readQr(source: Source, readers: Readers): Promise<QrRead> {
  let broke = false;
  let unsure = false;
  if (readers.detector && source.image) {
    try {
      const text = await withDetector(readers.detector, source.image);
      if (text && !nonAscii(text)) return found(text);
      unsure = !!text;
    } catch {
      broke = true; // the picture or the detector failed; jsQR may still read it
    }
  }
  try {
    const hit = await runJsqr(source, readers);
    if (hit && notUtf8(hit.chunks)) return { ok: false, reason: "encoding" };
    if (hit?.data) return found(hit.data);
    if (unsure) return { ok: false, reason: "unchecked" };
    return broke ? { ok: false, reason: "failed" } : { ok: false, reason: "none" };
  } catch {
    return { ok: false, reason: unsure ? "unchecked" : "failed" };
  }
}
