// The pages of a PDF drawn for the AI route (ADR 0014), with a fake pdf.js and a fake canvas: only the size of a page is read before the strips are planned, so a
// PDF that needs too many strips is refused before anything is drawn; a page is drawn one band at a time, with the viewport at the size the strip is sent
// at and the band moved to the top; the document is destroyed once the strips are made, also on a failure. The real drawing is checked by `pnpm e2e`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls: { render: Record<string, unknown>[]; destroyed: number; pageCleanups: number } = {
  render: [],
  destroyed: 0,
  pageCleanups: 0,
};
let pages: { width: number; height: number }[] = [];
let failOpen = false;
vi.mock("obsidian", () => ({
  loadPdfJs: async () => ({
    getDocument: () => ({
      promise: failOpen
        ? Promise.reject(new Error("broken"))
        : Promise.resolve({
            numPages: pages.length,
            getPage: async (n: number) => {
              const dims = pages[n - 1];
              return {
                view: [0, 0, dims.width, dims.height],
                getViewport: ({ scale }: { scale: number }) => ({
                  width: dims.width * scale,
                  height: dims.height * scale,
                }),
                render: (o: Record<string, unknown>) => (calls.render.push(o), { promise: Promise.resolve() }),
                cleanup: () => void calls.pageCleanups++,
              };
            },
            destroy: async () => void calls.destroyed++,
          }),
      destroy: async () => void calls.destroyed++,
    }),
  }),
}));

import { pdfRasters } from "../src/pdfRaster";
import { stripsOf } from "../src/receiptStrips";

beforeEach(() => {
  calls.render = [];
  calls.destroyed = 0;
  calls.pageCleanups = 0;
  failOpen = false;
  vi.stubGlobal("createEl", () => ({
    width: 0,
    height: 0,
    getContext: () => ({ fillStyle: "", fillRect: () => undefined }),
    toBlob: (done: (b: Blob) => void) => done(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])])),
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("pdfRasters", () => {
  it("plans from the size of the pages alone, and draws a band only when it is cut", async () => {
    pages = [{ width: 300, height: 842 }];
    const rasters = await pdfRasters(new ArrayBuffer(8));
    expect(rasters).toHaveLength(1);
    expect([rasters![0].width, rasters![0].height]).toEqual([600, 1684]);
    expect(calls.render).toHaveLength(0);
    const out = await stripsOf(rasters!);
    expect(out.ok && out.strips.length).toBe(2);
    expect(calls.render).toHaveLength(2);
    // The second band is moved up by its top, in the pixels it is drawn at.
    expect((calls.render[1].transform as number[])[5]).toBe(-1100);
    expect(calls.destroyed).toBe(1);
    expect(calls.pageCleanups).toBe(1);
  });
  it("refuses a PDF that needs more than 8 strips before anything is drawn, and still destroys the document", async () => {
    pages = Array.from({ length: 5 }, () => ({ width: 595, height: 842 }));
    const rasters = await pdfRasters(new ArrayBuffer(8));
    expect(await stripsOf(rasters!)).toEqual({ ok: false, reason: "tooTall" });
    expect(calls.render).toHaveLength(0);
    expect(calls.destroyed).toBe(1);
  });
  it("is undefined for a PDF that cannot be opened, and has no pages for an empty one", async () => {
    failOpen = true;
    expect(await pdfRasters(new ArrayBuffer(8))).toBeUndefined();
    failOpen = false;
    pages = [];
    expect(await pdfRasters(new ArrayBuffer(8))).toEqual([]);
    expect(calls.destroyed).toBe(2);
  });
  it("destroys the document when a page fails to draw", async () => {
    pages = [{ width: 300, height: 400 }];
    const rasters = await pdfRasters(new ArrayBuffer(8));
    vi.stubGlobal("createEl", () => ({ width: 0, height: 0, getContext: () => null }));
    expect(await stripsOf(rasters!)).toEqual({ ok: false, reason: "decode" });
    expect(calls.destroyed).toBe(1);
  });
});
