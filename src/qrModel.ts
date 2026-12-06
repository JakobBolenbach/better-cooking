// A QR code as pure data (issue #413, ADR 0012 choice 8, ADR 0017): the text of a card becomes a matrix of dark modules and one SVG path, for the
// card full screen on the page "Cards" (src/ui/cardScreen.tsx). The encoder is `qrcode-generator` (MIT). The text is UTF-8, error correction level M.
// No DOM, no Obsidian. A text that is too long for a QR code never throws; the result says so. Tested in tests/qrModel.test.ts.
import qrcode from "qrcode-generator";

/** Quiet zone around the code in modules (the standard asks for four). */
export const QR_QUIET = 4;

export interface QrModel {
  /** Modules per side, without the quiet zone. */
  size: number;
  /** Is the module at this row and column dark? */
  dark: (row: number, col: number) => boolean;
}

export type QrResult = { ok: true; model: QrModel } | { ok: false; reason: "empty" | "length" };

const utf8 = (s: string): number[] => [...new TextEncoder().encode(s)];

/** The QR code of a text, or why there is none. */
export function encodeQr(text: string): QrResult {
  if (!text) return { ok: false, reason: "empty" };
  try {
    qrcode.stringToBytes = utf8; // the library's own default writes one byte per character (ISO 8859-1)
    const code = qrcode(0, "M");
    code.addData(text, "Byte");
    code.make();
    return { ok: true, model: { size: code.getModuleCount(), dark: (r, c) => code.isDark(r, c) } };
  } catch {
    return { ok: false, reason: "length" };
  }
}

/** The dark modules as one SVG path in module units, offset by the quiet zone; with the width of the whole picture in modules. */
export function qrGeometry(model: QrModel, quiet = QR_QUIET): { width: number; path: string } {
  let path = "";
  for (let r = 0; r < model.size; r++) {
    let c = 0;
    while (c < model.size) {
      if (!model.dark(r, c)) {
        c++;
        continue;
      }
      let end = c;
      while (end < model.size && model.dark(r, end)) end++;
      path += `M${c + quiet} ${r + quiet}h${end - c}v1h-${end - c}z`;
      c = end;
    }
  }
  return { width: model.size + 2 * quiet, path };
}
