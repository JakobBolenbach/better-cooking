// Test helper (#413): a QR code of an invented text as RGBA pixels, made with the encoder of the app (src/qrModel.ts). No file, no real card.
import { encodeQr, QR_QUIET } from "../src/qrModel";
import type { Pixels } from "../src/qrRead";

/** The code as an RGBA picture: `scale` pixels per module, the quiet zone, dark modules black on white. */
export function qrPixels(text: string, scale = 6, o: { invert?: boolean; pad?: number } = {}): Pixels {
  const r = encodeQr(text);
  if (!r.ok) throw new Error("no code");
  const pad = o.pad ?? 0;
  const modules = r.model.size + 2 * QR_QUIET;
  const width = modules * scale + 2 * pad;
  const data = new Uint8ClampedArray(width * width * 4);
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++) {
      const mr = Math.floor((y - pad) / scale) - QR_QUIET;
      const mc = Math.floor((x - pad) / scale) - QR_QUIET;
      const inside = mr >= 0 && mc >= 0 && mr < r.model.size && mc < r.model.size;
      const dark = inside && r.model.dark(mr, mc);
      const v = dark !== !!o.invert ? 0 : 255;
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  return { data, width, height: width };
}

/** A picture of one colour (no code in it). */
export const blankPixels = (size = 120): Pixels => ({
  data: new Uint8ClampedArray(size * size * 4).fill(255),
  width: size,
  height: size,
});
