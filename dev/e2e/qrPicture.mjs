// A picture of a QR code for the e2e run (#413): the code is made with the app's own encoder (src/qrModel.ts, bundled for node once),
// the PNG is drawn and encoded inside the real Obsidian (a canvas), then handed to the file input of the card dialog like a picked photo.
import { build } from "esbuild";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..", "..");
const outfile = path.join(import.meta.dirname, ".run", "qrModel.bundle.mjs");
let lib;

/** The text as invented here, with a non-ASCII character on purpose (the UTF-8 path of the reader). */
export const QR_TEXT = "LP-0000-1111 Müller";

/** The PNG bytes (a Buffer) of a QR code of `text`, drawn in the page; `invert`: light modules on dark. */
export async function qrPng(page, text, { scale = 6, invert = false } = {}) {
  if (!lib) {
    await build({
      entryPoints: [path.join(repo, "src", "qrModel.ts")],
      bundle: true,
      format: "esm",
      platform: "node",
      outfile,
      logLevel: "error",
    });
    lib = await import(`${outfile}?${Date.now()}`);
  }
  const r = lib.encodeQr(text);
  if (!r.ok) throw new Error(`qrPng: no code (${r.reason})`);
  const n = r.model.size;
  const rows = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => r.model.dark(y, x)));
  const b64 = await page.evaluate(
    async ([m, quiet, s, inv]) => {
      const side = (m.length + 2 * quiet) * s;
      const c = document.createElement("canvas");
      c.width = c.height = side;
      const g = c.getContext("2d");
      g.fillStyle = inv ? "#000" : "#fff";
      g.fillRect(0, 0, side, side);
      g.fillStyle = inv ? "#fff" : "#000";
      m.forEach((row, y) => row.forEach((d, x) => d && g.fillRect((x + quiet) * s, (y + quiet) * s, s, s)));
      const blob = await new Promise((done) => c.toBlob(done, "image/png"));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    },
    [rows, lib.QR_QUIET, scale, invert],
  );
  return Buffer.from(b64, "base64");
}
