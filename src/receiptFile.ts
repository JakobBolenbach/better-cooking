// What a picked file is, from its first bytes and not from its name or the type the system claims (ADR 0014): a PDF, or a picture of the types
// the AI route takes (PNG, JPEG, WebP, HEIC where the platform decodes it). Pure, tested in tests/receiptFile.test.ts.
import { imageExtension } from "./imageType";

/** Largest file taken at all (a phone photo is a few MB; the one constant of the plugin for pictures, src/imageType.ts). A PDF has its own, smaller cap. */
export { MAX_IMAGE as RECEIPT_MAX_FILE_BYTES } from "./imageType";

export type FileKind = "pdf" | "png" | "jpg" | "webp" | "heic";

const ascii = (b: Uint8Array, from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));

const HEIC_BRANDS = ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"];
const AVIF_BRANDS = ["avif", "avis"];

/** A HEIC or HEIF file by the brands of its "ftyp" box (the main one and the compatible ones); an AVIF file, which can carry `mif1` too, is not one. */
function isHeic(b: Uint8Array): boolean {
  if (!ascii(b, 4, "ftyp")) return false;
  const end = Math.min(b.length, Math.max(16, new DataView(b.buffer, b.byteOffset).getUint32(0)));
  const brands: string[] = [String.fromCharCode(...b.subarray(8, 12))];
  for (let i = 16; i + 4 <= end; i += 4) brands.push(String.fromCharCode(...b.subarray(i, i + 4)));
  return brands.some((x) => HEIC_BRANDS.includes(x)) && !brands.some((x) => AVIF_BRANDS.includes(x));
}

/** The kind of a file by its signature; undefined for anything else (GIF, SVG and AVIF included). */
export function fileKind(data: ArrayBuffer): FileKind | undefined {
  const b = new Uint8Array(data.slice(0, 64));
  if (ascii(b, 0, "%PDF")) return "pdf";
  const ext = imageExtension(data);
  if (ext === "png" || ext === "jpg" || ext === "webp") return ext;
  return isHeic(b) ? "heic" : undefined;
}

/** The MIME type to hand to a decoder. */
export const MIME: Record<Exclude<FileKind, "pdf">, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
};

/** The extensions of the files the receipts take (the vault picker lists these, a vault file dragged onto the page is held to them): a PDF, or a picture for the user's own AI. */
export const RECEIPT_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "webp", "heic", "heif"];
