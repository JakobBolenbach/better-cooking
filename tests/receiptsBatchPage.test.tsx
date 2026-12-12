// @vitest-environment jsdom
// Several receipts at once (issue #551): the queue, "Receipt 2 of 5", Save and Skip, the own AI only on the click of each receipt, the summary, the cap. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { ReadOutcome, ReceiptDraft } from "../src/receiptsService";
import { useGuide } from "./setupHarness";
import { REWE_BON } from "./receipts/fixtures";
import { BATCH_MAX } from "../src/receiptBatch";

const g = useGuide();

const draft = (): ReceiptDraft => {
  const r = readReceiptText(REWE_BON);
  if (!r.ok) throw new Error(r.reason);
  return { receipt: r.receipt, source: "text", packHints: r.receipt.lines.map(() => "") };
};
const picture = (name: string): ReadOutcome => ({
  ok: false,
  message: "A picture.",
  aiSource: { name, data: new ArrayBuffer(4), kind: "image", fileKind: "png" },
  quiet: true,
});
/** By name: .pdf reads, .png is a picture for the AI, anything else cannot be read. */
const readFile = vi.fn(async (f: { name: string }): Promise<ReadOutcome> =>
  f.name.endsWith(".pdf")
    ? { ok: true, draft: draft() }
    : f.name.endsWith(".png")
      ? picture(f.name)
      : { ok: false, message: "Neither a PDF nor a picture." },
);

function api(over: Partial<ReceiptsApi> = {}) {
  readFile.mockClear();
  return {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile,
    aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false })),
    readWithAi: vi.fn(async () => ({ ok: true as const, draft: draft() })),
    readText: vi.fn(),
    duplicate: vi.fn(async () => undefined),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    save: vi.fn(async () => ({
      ok: true as const,
      chain: "REWE",
      date: "2026-12-04",
      totalCents: 935,
      path: "Receipts/2026/x.md",
      folder: "Receipts",
    })),
    ...over,
  };
}

const file = (name: string) => ({ name, size: 3, read: async () => new ArrayBuffer(3) });
const names = (...n: string[]) => n.map(file);
const mount = (a: ReceiptsApi, files = names("a.pdf", "b.png", "c.txt", "d.pdf")) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined, startFiles: files }), g.root));
};
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const byLabel = (label: string) =>
  [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
const tap = async (label: string) => {
  const b = byLabel(label);
  if (!b) throw new Error(`no button "${label}" in: ${g.root.textContent}`);
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  await flush();
};
const head = () => g.root.querySelector(".rz-bon-folge")?.textContent ?? "";

describe("a run of several receipts", () => {
  it("reads one file at a time, each when its turn comes, and shows Receipt n of N", async () => {
    const a = api();
    await mount(a);
    await flush();
    expect(head()).toContain("Receipt 1 of 4");
    expect(head()).toContain("a.pdf");
    expect(readFile).toHaveBeenCalledTimes(1);
    await tap("Save");
    expect(head()).toContain("Receipt 2 of 4");
    expect(readFile).toHaveBeenCalledTimes(2);
  });

  it("goes through save, the picture with its own click, an unreadable file, skip, and ends with the summary", async () => {
    const a = api();
    await mount(a);
    await flush();
    await tap("Save");
    // The picture: the offer with the text before the click, nothing sent yet.
    expect(g.root.textContent).toContain("Google Gemini");
    expect(g.root.textContent).toContain("only after your click");
    expect(a.readWithAi).not.toHaveBeenCalled();
    await tap("Read with my AI");
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    expect(head()).toContain("Receipt 2 of 4");
    await tap("Save");
    // c.txt cannot be read: passed over, d.pdf is next.
    await flush();
    expect(head()).toContain("Receipt 4 of 4");
    await tap("Skip");
    const text = g.root.textContent ?? "";
    expect(text).toContain("Saved: 2 · Skipped: 1 · Not readable: 1");
    expect(text).toContain("c.txt: Neither a PDF nor a picture.");
    expect(text).toContain("d.pdf: skipped");
    expect(a.save).toHaveBeenCalledTimes(2);
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for the pictures that nobody clicked, and skipping a picture sends nothing", async () => {
    const a = api();
    await mount(a, names("a.png", "b.png"));
    await flush();
    expect(head()).toContain("Receipt 1 of 2");
    await tap("Skip");
    expect(head()).toContain("Receipt 2 of 2");
    await tap("Skip");
    expect(a.readWithAi).not.toHaveBeenCalled();
    expect(g.root.textContent).toContain("Skipped: 2");
  });

  it("keeps the offer after a failed AI read and does not try again by itself", async () => {
    const a = api({ readWithAi: vi.fn(async () => ({ ok: false as const, message: "The AI could not." })) });
    await mount(a, names("a.png", "b.pdf"));
    await flush();
    await tap("Read with my AI");
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("The AI could not.");
    expect(byLabel("Read with my AI")).toBeDefined();
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
  });

  it("tells there is no AI instead of offering a click, and the picture can be skipped", async () => {
    const a = api({ aiInfo: () => ({ state: "none", provider: "", model: "", unsure: false }) });
    await mount(a, names("a.png", "b.pdf"));
    await flush();
    expect(byLabel("Read with my AI")).toBeUndefined();
    await tap("Skip");
    expect(head()).toContain("Receipt 2 of 2");
  });

  it("ends the run with Back: the rest counts as skipped and is not read", async () => {
    const a = api();
    await mount(a);
    await flush();
    await tap("Save");
    await act(async () => {
      (g.root.querySelector(".rz-zurueck-seite, .rz-ue-kopf button") as HTMLElement).click();
    });
    await flush();
    expect(readFile).toHaveBeenCalledTimes(2);
    expect(g.root.textContent).toContain("Saved: 1 · Skipped: 3 · Not readable: 0");
    expect(g.root.textContent).toContain("Not looked at");
  });

  it("opens the note of a saved receipt and goes on to a new import from the summary", async () => {
    const a = api();
    await mount(a, names("a.pdf", "b.pdf"));
    await flush();
    await tap("Save");
    await tap("Skip");
    await tap("Open note");
    expect(a.openNote).toHaveBeenCalledWith("Receipts/2026/x.md");
    await tap("Add another");
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
  });

  it("says when the cap cut the files", async () => {
    const a = api();
    const many = Array.from({ length: BATCH_MAX + 4 }, (_, i) => file(`bon-${i}.pdf`));
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
    const input = g.root.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: many.map((f) => new File(["x"], f.name)), configurable: true });
    await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await flush();
    expect(head()).toContain(`Receipt 1 of ${BATCH_MAX}`);
    expect(g.root.textContent).toContain(`Only the first ${BATCH_MAX} of ${BATCH_MAX + 4} files are taken`);
  });
});

describe("the choice from the device", () => {
  it("takes several files", async () => {
    await act(() => render(h(ReceiptsPage, { api: api(), onBack: () => undefined }), g.root));
    expect(g.root.querySelector<HTMLInputElement>('input[type="file"]')!.multiple).toBe(true);
  });

  it("reads one file as before: straight to the review, no run", async () => {
    const a = api();
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
    const input = g.root.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: [new File(["x"], "one.pdf")], configurable: true });
    await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await flush();
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector(".rz-bon-folge")).toBeNull();
    expect(byLabel("Save")).toBeDefined();
    expect(byLabel("Discard")).toBeDefined();
  });
});
