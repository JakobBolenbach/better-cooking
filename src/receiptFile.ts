// What a picked file is, from its first bytes and not from its name or the type the system claims (ADR 0014): a PDF, or a picture of the types
// the AI route takes (PNG, JPEG, WebP, HEIC where the platform decodes it). Pure, tested in tests/receiptFile.test.ts.
import { imageExtension } from "./imageType";

export type FileKind = "pdf" | "png" | "jpg" | "webp" | "heic";

/** Largest picture taken for a receipt (a phone photo is a few MB; it is cut down before it goes anywhere). */
export const RECEIPT_MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const ascii = (b: Uint8Array, from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));

/** The kind of a file by its signature; undefined for anything else (GIF and SVG included). */
export function fileKind(data: ArrayBuffer): FileKind | undefined {
  const b = new Uint8Array(data.slice(0, 16));
  if (ascii(b, 0, "%PDF")) return "pdf";
  const ext = imageExtension(data);
  if (ext === "png" || ext === "jpg" || ext === "webp") return ext;
  // ISO base media file: "ftyp" at 4 and a HEIC or HEIF brand.
  if (ascii(b, 4, "ftyp") && ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].some((x) => ascii(b, 8, x)))
    return "heic";
  return undefined;
}

/** The MIME type to hand to a decoder. */
export const MIME: Record<Exclude<FileKind, "pdf">, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
};
