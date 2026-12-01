// The real type of an image from its bytes, and base64 answers (ADR 0013, #267).
import { describe, expect, it } from "vitest";
import { fromBase64, imageExtension, imageFile, MAX_IMAGE } from "../src/imageType";

const bytes = (head: number[], size = 200) => {
  const b = new Uint8Array(size);
  b.set(head);
  return b.buffer;
};
const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, ...ascii("PNG\r\n"), 0x1a, 0x0a];
const WEBP = [...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")];

describe("imageExtension", () => {
  it("knows JPEG, PNG, WebP and GIF by their signature", () => {
    expect(imageExtension(bytes(JPEG))).toBe("jpg");
    expect(imageExtension(bytes(PNG))).toBe("png");
    expect(imageExtension(bytes(WEBP))).toBe("webp");
    expect(imageExtension(bytes(ascii("GIF89a")))).toBe("gif");
  });
  it("refuses SVG, HTML, text and an empty file whatever they claim to be", () => {
    expect(imageExtension(new TextEncoder().encode("<svg xmlns='x'><script/></svg>").buffer)).toBeUndefined();
    expect(imageExtension(new TextEncoder().encode("<!doctype html>").buffer)).toBeUndefined();
    expect(imageExtension(new ArrayBuffer(0))).toBeUndefined();
    expect(imageExtension(bytes(ascii("RIFF....WAVE")))).toBeUndefined();
  });
});

describe("imageFile", () => {
  it("accepts a known type of a sensible size and refuses a tiny or a huge one", () => {
    expect(imageFile(bytes(JPEG))?.extension).toBe("jpg");
    expect(imageFile(bytes(JPEG, 10))).toBeUndefined();
    expect(imageFile(bytes(JPEG, MAX_IMAGE + 1))).toBeUndefined();
    expect(imageFile(bytes([1, 2, 3]))).toBeUndefined();
  });
});

describe("fromBase64", () => {
  it("decodes base64, also with line breaks or a data prefix", () => {
    const text = btoa("hello world");
    expect(new Uint8Array(fromBase64(text)!)).toEqual(new TextEncoder().encode("hello world"));
    expect(
      fromBase64(`data:image/png;base64,${text.slice(0, 4)}\\n${text.slice(4)}`.replace("\\n", "\n")),
    ).toBeDefined();
  });
  it("is undefined for text that is no base64", () => {
    expect(fromBase64("")).toBeUndefined();
    expect(fromBase64("not base64 !!")).toBeUndefined();
    expect(fromBase64("<svg/>")).toBeUndefined();
  });
});
