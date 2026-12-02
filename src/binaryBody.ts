// What the transport hands over for a big file (issue #238, Lidl's flyer PDF): whether the body is a PDF (the magic bytes "%PDF-" and no text or page
// content type), and, for a small body that is no PDF, its text, so that a challenge page of a CDN (status 200) is seen as a refusal by
// `classifyResponse` like on the text path. A PDF is never decoded as text. Pure. Tests: tests/priceFetchBinary.test.ts.

import type { BinaryResponse } from "./chains/types";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
/** The most of a body that is decoded as text to look for a challenge page (the limit of `classifyResponse`). */
const HEAD_BYTES = 150_000;

/** Is the body a PDF: it starts with "%PDF-" and the server does not say it is a page or text. */
export function isPdf(data: ArrayBuffer | undefined, headers: Record<string, string>): boolean {
  if (!data || data.byteLength < PDF_MAGIC.length) return false;
  const head = new Uint8Array(data, 0, PDF_MAGIC.length);
  return PDF_MAGIC.every((b, i) => head[i] === b) && !/^text\/|html|json/i.test(headers["content-type"] ?? "");
}

/** The body as text when it is small and no PDF (a challenge page of a CDN looks like that), else "": the file itself is never decoded. */
export function binaryHead(b: BinaryResponse): string {
  if (isPdf(b.data, b.headers) || b.data.byteLength > HEAD_BYTES) return "";
  try {
    return new TextDecoder().decode(b.data);
  } catch {
    return "";
  }
}
