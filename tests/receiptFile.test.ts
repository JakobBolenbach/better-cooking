// What a picked file is, by its first bytes (ADR 0014): the type a name or the system claims is never trusted.
import { describe, expect, it } from "vitest";
import { fileKind } from "../src/receiptFile";

const bytes = (...b: (number | string)[]) =>
  new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x]))).buffer;

describe("fileKind", () => {
  it("knows PDF, PNG, JPEG, WebP and HEIC by their signatures", () => {
    expect(fileKind(bytes("%PDF-1.7"))).toBe("pdf");
    expect(fileKind(bytes(0x89, "PNG\r\n", 0x1a, 0x0a))).toBe("png");
    expect(fileKind(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(fileKind(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("webp");
    expect(fileKind(bytes(0, 0, 0, 24, "ftypheic", 0, 0, 0, 0))).toBe("heic");
    expect(fileKind(bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0))).toBe("heic");
    expect(fileKind(bytes(0, 0, 0, 24, "ftypisom", 0, 0, 0, 0, "mif1", "heic"))).toBe("heic");
  });
  it("refuses GIF, SVG, text, other ISO media (an MP4) and an empty file", () => {
    expect(fileKind(bytes("GIF89a"))).toBeUndefined();
    expect(fileKind(bytes("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeUndefined();
    expect(fileKind(bytes("hello"))).toBeUndefined();
    expect(fileKind(bytes(0, 0, 0, 24, "ftypisom", 0, 0, 0, 0))).toBeUndefined();
    // AVIF, also with the generic HEIF brand among the compatible ones, is no HEIC and is not saved as one.
    expect(fileKind(bytes(0, 0, 0, 28, "ftypavif", 0, 0, 0, 0, "mif1", "avif"))).toBeUndefined();
    expect(fileKind(bytes(0, 0, 0, 28, "ftypmif1", 0, 0, 0, 0, "avif", "miaf"))).toBeUndefined();
    expect(fileKind(new ArrayBuffer(0))).toBeUndefined();
  });
});
