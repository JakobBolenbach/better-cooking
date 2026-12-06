// @vitest-environment jsdom
// The browser side of reading a QR code (#413): the canvas and the picture element are made without being appended to the document
// (Obsidian's `createEl` on a document appends, and a document takes only one element). Canvas, image decoding and bitmaps are stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomPolyfill } from "../dev/domPolyfill";
import { readQrFromFile } from "../src/qrPixels";

describe("readQrFromFile", () => {
  const closed = vi.fn();
  beforeEach(() => {
    installDomPolyfill();
    Object.assign(window, { activeDocument: document, activeWindow: window });
    vi.stubGlobal("OffscreenCanvas", undefined);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(() => Promise.resolve({ width: 40, height: 30, close: closed })),
    );
    // a picture element whose header is read at once (jsdom decodes nothing)
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 40;
        naturalHeight = 30;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () =>
        ({
          drawImage: () => undefined,
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4).fill(255),
            width: w,
            height: h,
          }),
        }) as never,
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("finds no code in a blank picture (not a failure from making the canvas) and closes the bitmap", async () => {
    const children = document.children.length;
    const r = await readQrFromFile(new Blob(["x"], { type: "image/png" }));
    expect(r).toEqual({ ok: false, reason: "none" });
    expect(closed).toHaveBeenCalled();
    expect(document.children.length).toBe(children);
  });
});
