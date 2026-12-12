// @vitest-environment jsdom
// The run of several receipts (issue #551), the edges: an AI answer that comes while the run could move on, Back and Esc in every phase, the files the cap left
// out, the focus, a failed save, a file that throws, and the AI chosen at the click of each receipt. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { AiChoiceApi } from "../src/ui/aiPicker";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { readReceiptText } from "../src/receipts/readReceipt";
import { GENERIC_PARSER } from "../src/receipts/genericLayout";
import type { ReadOutcome, ReceiptDraft } from "../src/receiptsService";
import { useGuide } from "./setupHarness";
import { REWE_BON } from "./receipts/fixtures";

const g = useGuide();

const draft = (): ReceiptDraft => {
  const r = readReceiptText(REWE_BON);
  if (!r.ok) throw new Error(r.reason);
  return { receipt: r.receipt, source: "text", packHints: r.receipt.lines.map(() => "") };
};
/** A text PDF the general reader read with a difference: the review offers the AI read of the same file. */
const withDifference = (): ReceiptDraft => {
  const d = draft();
  return {
    ...d,
    source: "pdf",
    receipt: { ...d.receipt, parser: GENERIC_PARSER, totalCents: d.receipt.totalCents + 100 },
    original: { name: "a.pdf", data: new ArrayBuffer(4), kind: "pdf" },
  };
};
const picture = (name: string): ReadOutcome => ({
  ok: false,
  message: "A picture.",
  aiSource: { name, data: new ArrayBuffer(4), kind: "image", fileKind: "png" },
  quiet: true,
});
const pending = <T,>() => {
  let done!: (v: T) => void;
  const promise = new Promise<T>((r) => (done = r));
  return { promise, done };
};
const byName = (make: (name: string) => ReadOutcome | Promise<ReadOutcome>) =>
  vi.fn(async (f: { name: string }) => make(f.name));
const reads = (name: string): ReadOutcome => (name.endsWith(".png") ? picture(name) : { ok: true, draft: draft() });

function api(over: Partial<ReceiptsApi> = {}) {
  return {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: byName(reads),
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
      path: "Receipts/x.md",
      folder: "Receipts",
    })),
    ...over,
  };
}
const file = (name: string) => ({ name, size: 3, read: async () => new ArrayBuffer(3) });
/** Mounts the run; `back()` is the Esc of the App (what the page registered last). */
async function mount(a: ReceiptsApi, ...names: string[]) {
  let back: (() => void) | null = null;
  g.root.classList.add("rz-app");
  await act(() =>
    render(
      h(ReceiptsPage, {
        api: a,
        onBack: () => undefined,
        startFiles: names.map(file),
        registerBack: (b) => void (back = b),
      }),
      g.root,
    ),
  );
  return { esc: () => act(async () => void back?.()), hasEsc: () => back !== null };
}
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const btn = (label: string) =>
  [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
const tap = async (label: string) => {
  const b = btn(label);
  if (!b) throw new Error(`no button "${label}" in: ${g.root.textContent}`);
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  await flush();
};
const head = () => g.root.querySelector(".rz-bon-folge")?.textContent ?? "";
const back = () => g.root.querySelector<HTMLElement>(".rz-ue-kopf button")!;

describe("an AI answer while the run could move on", () => {
  it("keeps Skip and Back from moving the run while the AI reads a picture; the answer is for that receipt", async () => {
    const wait = pending<ReadOutcome>();
    const a = api({ readWithAi: vi.fn(() => wait.promise) });
    await mount(a, "a.png", "b.pdf");
    await flush();
    await tap("Read with my AI");
    expect(btn("Skip")!.disabled).toBe(true);
    await act(async () => void back().click());
    expect(g.root.querySelector(".rz-bon-folge-ende")).toBeNull();
    await act(async () => wait.done({ ok: true, draft: draft() }));
    await flush();
    expect(head()).toContain("Receipt 1 of 2");
    expect(head()).toContain("a.png");
    expect(btn("Save")).toBeDefined();
    await tap("Save");
    expect(head()).toContain("b.pdf");
  });

  it("locks Save, Skip and Back while the AI reads the same file again in a review, and keeps the receipt", async () => {
    const wait = pending<ReadOutcome>();
    const a = api({
      readFile: byName(() => ({ ok: true, draft: withDifference() })),
      readWithAi: vi.fn(() => wait.promise),
    });
    await mount(a, "a.pdf", "b.pdf");
    await flush();
    await tap("Read with my AI");
    expect(btn("Skip")!.disabled).toBe(true);
    expect(btn("Save with difference")!.disabled).toBe(true);
    await act(async () => void back().click());
    expect(head()).toContain("Receipt 1 of 2");
    await act(async () => wait.done({ ok: true, draft: draft() }));
    await flush();
    expect(head()).toContain("Receipt 1 of 2");
    expect(btn("Skip")!.disabled).toBe(false);
  });
});

describe("Esc and Back", () => {
  it("end the run from the state of reading", async () => {
    const never = new Promise<ReadOutcome>(() => undefined);
    const s = await mount(api({ readFile: vi.fn(() => never) }), "a.pdf", "b.pdf");
    await flush();
    await s.esc();
    expect(g.root.textContent).toContain("Skipped: 2");
    expect(s.hasEsc()).toBe(false);
  });
  it("end the run from the offer of the AI", async () => {
    const s = await mount(api(), "a.png", "b.pdf");
    await flush();
    await s.esc();
    expect(g.root.textContent).toContain("Saved: 0 · Skipped: 2");
  });
  it("end the run from a review, and ask first after corrections with the text of the run", async () => {
    const s = await mount(api(), "a.pdf", "b.pdf", "c.pdf");
    await flush();
    const name = g.root.querySelector<HTMLInputElement>("input")!;
    await act(() => {
      name.value = "Edited";
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await s.esc();
    expect(g.root.textContent).toContain("skip the remaining receipts");
    await s.esc();
    expect(g.root.textContent).not.toContain("skip the remaining receipts");
    await act(async () => void back().click());
    await tap("Discard");
    expect(g.root.textContent).toContain("Saved: 0 · Skipped: 3");
  });
  it("leave a summary that nobody can answer for: no question, no way registered", async () => {
    const s = await mount(api(), "a.pdf", "b.pdf");
    await flush();
    await act(async () => void back().click());
    await flush();
    expect(g.root.querySelector(".rz-bon-fuss")).toBeNull();
    expect(s.hasEsc()).toBe(false);
  });
});

describe("Esc after the run moved on", () => {
  it("still ends the run after a file that could not be read", async () => {
    const readFile = byName((n) => (n.endsWith(".txt") ? { ok: false, message: "No." } : reads(n)));
    const s = await mount(api({ readFile }), "a.txt", "b.pdf", "c.pdf");
    await flush();
    await flush();
    expect(head()).toContain("Receipt 2 of 3");
    await s.esc();
    expect(g.root.textContent).toContain("Skipped: 2 · Not readable: 1");
  });
  it("asks nothing after the AI replaced the review", async () => {
    const readFile = byName(() => ({ ok: true, draft: withDifference() }));
    const s = await mount(api({ readFile }), "a.pdf", "b.pdf");
    await flush();
    await tap("Read with my AI");
    await s.esc();
    expect(g.root.textContent).not.toContain("skip the remaining receipts");
    expect(g.root.textContent).toContain("Skipped: 2");
  });
});

describe("the wait for the AI and the save", () => {
  it("says that the AI is still reading while it does, in the offer and in a review", async () => {
    const wait = pending<ReadOutcome>();
    const second = pending<ReadOutcome>();
    const readWithAi = vi.fn().mockReturnValueOnce(wait.promise).mockReturnValue(second.promise);
    await mount(api({ readWithAi }), "a.png");
    await flush();
    await tap("Read with my AI");
    expect(g.root.querySelector(".rz-bon-ki [role=status]")?.textContent).toContain("still reading");
    await act(async () => wait.done({ ok: true, draft: withDifference() }));
    await flush();
    await tap("Read with my AI");
    expect(g.root.querySelector(".rz-bon-ki [role=status]")?.textContent).toContain("still reading");
  });
  it("cannot be clicked while the receipt is being saved (one receipt alone), and a late answer is not taken", async () => {
    const saving = pending<{ ok: false; message: string }>();
    const a = api({ save: vi.fn(() => saving.promise) });
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined, start: withDifference() }), g.root));
    await act(async () => void btn("Save with difference")!.click());
    expect(btn("Read with my AI")!.disabled).toBe(true);
    await act(async () => saving.done({ ok: false, message: "No." }));
    await flush();
    expect(btn("Read with my AI")!.disabled).toBe(false);
  });
});

describe("the end of a run", () => {
  it("names the files the cap left out, and the hint stays while the run goes on", async () => {
    const a = api();
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
    const input = g.root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const many = Array.from({ length: 22 }, (_, i) => new File(["x"], `bon-${i + 1}.pdf`));
    Object.defineProperty(input, "files", { value: many, configurable: true });
    await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await flush();
    await tap("Save");
    expect(g.root.textContent).toContain("Only the first 20 of 22 files are taken");
    await act(async () => void back().click());
    await flush();
    expect(g.root.textContent).toContain("(2): bon-21.pdf, bon-22.pdf");
  });
  it("puts the focus on the heading of the summary, and on the progress line when the turn moves on", async () => {
    await mount(api(), "a.pdf", "b.png");
    await flush();
    await tap("Save");
    expect(document.activeElement).toBe(g.root.querySelector(".rz-bon-folge"));
    await tap("Skip");
    expect(document.activeElement).toBe(g.root.querySelector(".rz-bon-folge-titel"));
  });
  it("shows the tick only when something was saved", async () => {
    await mount(api(), "a.png");
    await flush();
    await tap("Skip");
    expect(g.root.querySelector(".rz-bon-folge-ende [role=status] svg")).toBeNull();
  });
});

describe("failures", () => {
  it("keeps the review and says so when Save fails, and goes on after a later save", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, message: "Could not save." })
      .mockResolvedValue({ ok: true, chain: "REWE", date: "2026-12-04", totalCents: 935, path: "p.md", folder: "F" });
    await mount(api({ save }), "a.pdf", "b.pdf");
    await flush();
    await tap("Save");
    expect(head()).toContain("Receipt 1 of 2");
    expect(g.root.textContent).toContain("Could not save.");
    await tap("Save");
    expect(head()).toContain("Receipt 2 of 2");
  });
  it("counts a file whose read throws as not readable and goes on", async () => {
    const readFile = byName((n) => (n === "a.pdf" ? Promise.reject(new Error("EISDIR")) : reads(n)));
    await mount(api({ readFile }), "a.pdf", "b.pdf");
    await flush();
    await flush();
    expect(head()).toContain("Receipt 2 of 2");
    await tap("Skip");
    expect(g.root.textContent).toContain("a.pdf: File not readable");
    expect(g.root.textContent).toContain("Not readable: 1");
  });
});

describe("the AI chosen at the click", () => {
  const info = (id: string): AiInfo => ({ id, label: `AI ${id}`, ready: true, vision: "yes" });
  it("is read for each receipt at its own click", async () => {
    const all = [info("aaaaaaaa"), info("bbbbbbbb")];
    const kept: Partial<Record<AiKind, string>> = {};
    const aiChoice: AiChoiceApi = {
      read: () => pickFor("receipt", all, "aaaaaaaa", kept.receipt),
      choose: (id) => void (kept.receipt = id),
    };
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(async () => ({ ok: false as const, message: "no" }));
    await mount(api({ aiChoice, readWithAi }), "a.png", "b.png");
    await flush();
    const pick = (id: string) =>
      act(() => {
        const s = g.root.querySelector<HTMLSelectElement>(".rz-bon-ki .rz-ki-wahl select")!;
        s.value = id;
        s.dispatchEvent(new Event("change", { bubbles: true }));
      });
    await pick("bbbbbbbb");
    await tap("Read only this receipt");
    await tap("Skip");
    await pick("aaaaaaaa");
    await tap("Read with my AI");
    expect(readWithAi.mock.calls.map((c) => [c[0].name, c[1]])).toEqual([
      ["a.png", "bbbbbbbb"],
      ["b.png", "aaaaaaaa"],
    ]);
  });
});
