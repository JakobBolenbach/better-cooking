// The receipts service and the AI route (ADR 0014, route 2): a picked picture is only offered, a PDF whose text cannot be read is offered by its failure reason,
// the AI read becomes a draft with source ai-photo that is saved only through the review, and the picture is kept as the original only if the user chooses.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    extension: string;
    stat = { mtime: 1 };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

let pdfResult: { ok: false; reason: string } = { ok: false, reason: "scan" };
vi.mock("../src/receipts/readPdf", () => ({ readReceiptPdf: async () => pdfResult }));

import { readHead } from "../src/receiptNote";
import type { ReceiptVision } from "../src/receiptsAi";
import type { Strip } from "../src/receiptStrips";
import { setup } from "./receiptsHarness";

const bytes = (...b: (number | string)[]) =>
  new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x]))).buffer;
const PNG = () => bytes(0x89, "PNG\r\n", 0x1a, 0x0a, 1, 2, 3, 4);
const answer = JSON.stringify({
  chain: "REWE",
  date: "2026-12-04",
  time: "18:42",
  total: 3.16,
  lines: [{ name: "KIWI GOLD", qty: 4, unit: "Stk", unitPrice: 0.79, total: 3.16 }],
});

function withVision(text = answer) {
  const info = { state: "ready" as const, provider: "Test AI", model: "tm-1", unsure: false };
  const ask = vi.fn(async (_strips: unknown) => ({ ok: true as const, text, model: "tm-1" }));
  const vision = {
    info: vi.fn((_id?: string) => info),
    open: vi.fn((_id?: string) => ({ ok: true as const, info, ask: (strips: Strip[]) => ask(strips) })),
    strips: vi.fn(async (_what: { data: ArrayBuffer }) => ({
      ok: true as const,
      strips: [{ mime: "image/jpeg" as const, data: new Uint8Array(4) }],
    })),
    ask,
  } satisfies ReceiptVision & { ask: unknown };
  const s = setup();
  // The service takes the vision from its host: the harness builds it without one, so it is put in the host object.
  (s.service as unknown as { host: { vision?: ReceiptVision } }).host.vision = vision;
  return { s, vision };
}

describe("readFile", () => {
  it("offers a picture to the AI and sends and reads nothing", async () => {
    const { s, vision } = withVision();
    const r = await s.service.readFile("bon.png", 8, async () => PNG());
    expect(!r.ok && r.aiSource).toMatchObject({ name: "bon.png", kind: "image", fileKind: "png" });
    expect(!r.ok && r.message).toContain("This is a picture");
    expect(!r.ok && r.quiet).toBe(true);
    expect(vision.strips).not.toHaveBeenCalled();
    expect(vision.ask).not.toHaveBeenCalled();
    expect([...s.texts.keys()]).toEqual([]);
  });
  it("goes by the first bytes: a PDF named .jpg is a PDF, a PNG named .pdf is read as a PDF by name only through the PDF reader", async () => {
    const { s } = withVision();
    pdfResult = { ok: false, reason: "layout" };
    const r = await s.service.readFile("scan.jpg", 8, async () => bytes("%PDF-1.7 ..."));
    expect(!r.ok && r.aiSource?.kind).toBe("pdf");
  });
  it("reads a file named .pdf that is a picture as a picture, and holds a real PDF over 5 MB to its own cap", async () => {
    const { s } = withVision();
    const asPicture = await s.service.readFile("scan.pdf", 8, async () => PNG());
    expect(!asPicture.ok && asPicture.aiSource?.kind).toBe("image");
    pdfResult = { ok: false, reason: "size" };
    const big = new Uint8Array(5 * 1024 * 1024 + 10);
    big.set([0x25, 0x50, 0x44, 0x46]);
    const r = await s.service.readFile("big.pdf", big.length, async () => big.buffer);
    expect(!r.ok && r.aiSource).toBeUndefined();
    const huge = vi.fn(async () => PNG());
    const h = await s.service.readFile("huge.pdf", 15_000_001, huge);
    expect(huge).not.toHaveBeenCalled();
    expect(!h.ok && h.message).toContain("5 MB");
  });
  it("refuses other files and a picture over 15 MB before its bytes are read", async () => {
    const { s } = withVision();
    const read = vi.fn(async () => bytes("GIF89a"));
    expect((await s.service.readFile("a.gif", 6, read)).ok).toBe(false);
    const big = vi.fn(async () => PNG());
    const r = await s.service.readFile("big.png", 15 * 1024 * 1024 + 1, big);
    expect(big).not.toHaveBeenCalled();
    expect(!r.ok && r.message).toContain("larger than 15 MB");
    expect(!r.ok && r.aiSource).toBeUndefined();
  });
});

describe("a PDF that cannot be read", () => {
  it.each(["scan", "layout", "lines", "total"])(
    "offers the AI route for the reason %s, with the bytes of the original",
    async (reason) => {
      const { s } = withVision();
      pdfResult = { ok: false, reason };
      const data = bytes("%PDF-1.7 abc");
      const r = await s.service.readPdf("bon.pdf", 8, async () => data);
      expect(!r.ok && r.aiSource).toMatchObject({ name: "bon.pdf", kind: "pdf", fileKind: "pdf" });
      expect(!r.ok && r.aiSource?.data.byteLength).toBe(data.byteLength);
      // Only the plain fact "no reader of our own" is a quiet note; the reader errors of a text PDF stay warnings (#537).
      expect(!r.ok && r.quiet).toBe(reason === "scan");
    },
  );
  it.each(["size", "pages", "items", "failed", "empty"])("does not offer it for the reason %s", async (reason) => {
    const { s } = withVision();
    pdfResult = { ok: false, reason };
    const r = await s.service.readPdf("bon.pdf", 8, async () => bytes("%PDF-1.7"));
    expect(!r.ok && r.aiSource).toBeUndefined();
  });
});

describe("readWithAi", () => {
  it("makes one request and a draft for the review with source ai-photo, the model as parser and the picture as original; nothing is written", async () => {
    const { s, vision } = withVision();
    const offer = await s.service.readFile("bon.png", 8, async () => PNG());
    const r = await s.service.readWithAi(
      !offer.ok && offer.aiSource ? offer.aiSource : (undefined as never),
      undefined,
    );
    expect(vision.ask).toHaveBeenCalledTimes(1);
    if (!r.ok) throw new Error(r.message);
    expect([r.draft.source, r.draft.receipt.parser, r.draft.original?.name, r.draft.original?.kind]).toEqual([
      "ai-photo",
      "tm-1",
      "bon.png",
      "png",
    ]);
    expect(r.draft.receipt.lines).toHaveLength(1);
    expect([...s.texts.keys()]).toEqual([]);
  });
  it("hands the decoder a copy, so the original keeps its bytes", async () => {
    const { s, vision } = withVision();
    const data = PNG();
    vision.strips.mockImplementationOnce(async (w: { data: ArrayBuffer }) => {
      structuredClone(w.data, { transfer: [w.data] });
      return { ok: true as const, strips: [{ mime: "image/jpeg" as const, data: new Uint8Array(4) }] };
    });
    const r = await s.service.readWithAi({ name: "bon.png", data, kind: "image", fileKind: "png" }, undefined);
    expect(r.ok && r.draft.original?.data.byteLength).toBe(data.byteLength);
    expect(data.byteLength).toBeGreaterThan(0);
  });
  it("lets one request run at a time: a second call waits for a click again, and the first still finishes", async () => {
    const { s, vision } = withVision();
    let release: () => void = () => undefined;
    vision.ask.mockImplementationOnce(
      () => new Promise((done) => (release = () => done({ ok: true as const, text: answer, model: "tm-1" }))),
    );
    const source = { name: "bon.png", data: PNG(), kind: "image" as const, fileKind: "png" as const };
    const first = s.service.readWithAi(source, undefined);
    await vi.waitFor(() => expect(vision.ask).toHaveBeenCalledTimes(1));
    const second = await s.service.readWithAi(source, undefined);
    expect(!second.ok && second.message).toContain("is reading a receipt");
    expect(vision.ask).toHaveBeenCalledTimes(1);
    release();
    expect((await first).ok).toBe(true);
    expect((await s.service.readWithAi(source, undefined)).ok).toBe(true);
    expect(vision.ask).toHaveBeenCalledTimes(2);
  });
  it("sends the id of the chosen AI on, and sends nothing for one that cannot be opened", async () => {
    const { s, vision } = withVision();
    const source = { name: "bon.png", data: PNG(), kind: "image" as const, fileKind: "png" as const };
    await s.service.readWithAi(source, "bbbbbbbb");
    expect(vision.open).toHaveBeenCalledWith("bbbbbbbb");
    vision.open.mockReturnValueOnce({ ok: false as never, message: "The chosen AI is no longer ready." } as never);
    const r = await s.service.readWithAi(source, "cccccccc");
    expect(!r.ok && r.message).toBe("The chosen AI is no longer ready.");
    expect(vision.ask).toHaveBeenCalledTimes(1);
  });
  it("says there is no AI without a request when none is set up", async () => {
    const s = setup();
    expect(s.service.visionInfo(undefined).state).toBe("none");
    const r = await s.service.readWithAi({ name: "bon.png", data: PNG(), kind: "image", fileKind: "png" }, undefined);
    expect(!r.ok && r.message).toContain("own AI");
  });
  it("saves the AI read as source ai-photo, and the picture as original (with its extension) only when kept", async () => {
    const { s } = withVision();
    const r = await s.service.readWithAi({ name: "bon.jpeg", data: PNG(), kind: "image", fileKind: "jpg" }, undefined);
    if (!r.ok) throw new Error(r.message);
    const out = await s.service.save(r.draft, r.draft.receipt, true);
    if (!out.ok) throw new Error(out.message);
    const head = readHead(s.texts.get(out.path) ?? "");
    expect([head?.source, head?.parser]).toEqual(["ai-photo", "tm-1"]);
    expect(head?.original).toMatch(/\.jpg\]\]$/);
    const out2 = await s.service.save(r.draft, { ...r.draft.receipt, totalCents: 400 }, false);
    expect(out2.ok && readHead(s.texts.get(out2.path) ?? "")?.original).toBeUndefined();
  });
});
