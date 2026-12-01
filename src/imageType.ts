// The real type of an image from its first bytes (not from a header or a name an answer claims): only the raster types
// the plugin stores as a cover. SVG is left out on purpose (it can carry script). Pure, tests in tests/imageType.test.ts.

/** Largest picture the plugin stores as a cover, in bytes (also the limit for a downloaded one, src/localImport.ts). */
export const MAX_IMAGE = 15_000_000;

export type ImageFile = { extension: "jpg" | "png" | "webp" | "gif"; data: ArrayBuffer };

const ascii = (b: Uint8Array, from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));

/** The extension of a JPEG, PNG, WebP or GIF by its signature; undefined for anything else (also for an empty file). */
export function imageExtension(data: ArrayBuffer): ImageFile["extension"] | undefined {
  const b = new Uint8Array(data.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && ascii(b, 1, "PNG\r\n")) return "png";
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return "webp";
  if (ascii(b, 0, "GIF8")) return "gif";
  return undefined;
}

/** The bytes as a cover image if they are a known type and not too big; undefined otherwise. */
export function imageFile(data: ArrayBuffer): ImageFile | undefined {
  if (data.byteLength < 100 || data.byteLength > MAX_IMAGE) return undefined;
  const extension = imageExtension(data);
  return extension ? { extension, data } : undefined;
}

/** Base64 text (also with line breaks or a "data:" prefix) as bytes; undefined if it is not valid base64. */
export function fromBase64(text: string): ArrayBuffer | undefined {
  const clean = text.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!clean || clean.length > MAX_IMAGE * 1.4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return undefined;
  try {
    const raw = atob(clean);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out.buffer;
  } catch {
    return undefined;
  }
}
