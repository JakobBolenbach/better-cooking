// @vitest-environment jsdom
// "Read all N with my AI" in a run of several receipts (ADR 0014, owner decision 12.12.2026, issue #594): one click, one request for each receipt one after the other,
// all to the AI chosen at the click; an answer for the receipt it was asked for; a failure that keeps its own offer; Stop; Back and Esc locked while it goes. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import { aiRunFrom } from "../src/receiptBatch";
import { lean, restore } from "../src/receiptCollect";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { AiChoiceApi } from "../src/ui/aiPicker";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { ReadOutcome, ReceiptDraft } from "../src/receiptsService";
import { useGuide } from "./setupHarness";
import { REWE_BON } from "./receipts/fixtures";

const g = useGuide();

const draft = (name?: string): ReceiptDraft => {
  const r = readReceiptText(REWE_BON);
  if (!r.ok) throw new Error(r.reason);
  return {
    receipt: r.receipt,
    source: "ai-photo",
    packHints: r.receipt.lines.map(() => ""),
    ...(name ? { original: { name, data: new ArrayBuffer(4), kind: "png" as const } } : {}),
  };
};
const picture = (name: string): ReadOutcome => ({
  ok: false,
  message: "A picture.",
  aiSource: { name, data: new ArrayBuffer(4), kind: "image", fileKind: "png" },
  quiet: true,
});
const reads = (name: string): ReadOutcome => (name.endsWith(".png") ? picture(name) : { ok: true, draft: draft() });
const pending = <T,>() => {
  let done!: (v: T) => void;
  const promise = new Promise<T>((r) => (done = r));
  return { promise, done };
};
function api(over: Partial<ReceiptsApi> = {}) {
  return {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(async (f: { name: string }) => reads(f.name)),
    aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false })),
    readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(async (s) => ({ ok: true, draft: draft(s.name) })),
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
  return { esc: () => act(async () => void back?.()) };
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
const ALL = "Read all 3 with my AI";

describe("which receipts one click covers", () => {
  it("is the receipt of the turn and the later pictures, not a PDF", () => {
    const f = ["a.pdf", "b.PNG", "c.pdf", "d.jpeg", "e.heic"].map((name) => ({ name }));
    expect(aiRunFrom(f, 1)).toEqual([1, 3, 4]);
    expect(aiRunFrom(f, 4)).toEqual([4]);
    expect(aiRunFrom(f, 0)).toEqual([0, 1, 3, 4]);
    expect(aiRunFrom(f, 1, (i) => i === 3)).toEqual([1, 4]);
  });
});

describe("Read all with my AI", () => {
  it("names the provider, the model and the number before the click, and sends nothing before it", async () => {
    const a = api();
    await mount(a, "a.png", "b.png", "c.png");
    await flush();
    expect(g.root.textContent).toContain("3 receipts go one after the other to Google Gemini (model gem-1)");
    expect(g.root.textContent).toContain("one request for each receipt");
    expect(btn(ALL)).toBeDefined();
    // The one main button; the single click is a plain one, and the "each receipt on its own" line is gone.
    expect(btn(ALL)!.classList.contains("rz-knopf-haupt")).toBe(true);
    expect(btn("Read only this receipt")!.classList.contains("rz-knopf-haupt")).toBe(false);
    expect(g.root.querySelectorAll(".rz-knopf-haupt")).toHaveLength(1);
    expect(g.root.textContent).not.toContain("Each receipt is asked on its own");
    expect(a.readWithAi).not.toHaveBeenCalled();
    // The bytes of the later pictures are not read before the click either.
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("has no button for a single receipt of the run for the AI", async () => {
    await mount(api(), "a.png", "b.pdf");
    await flush();
    expect(btn("Read with my AI")).toBeDefined();
    expect(g.root.textContent).not.toContain("Read all");
  });
  it("has no button where the AI does not take pictures", async () => {
    const aiInfo = vi.fn(() => ({ state: "no-images" as const, provider: "P", model: "m", unsure: false }));
    await mount(api({ aiInfo }), "a.png", "b.png");
    await flush();
    expect(g.root.textContent).not.toContain("Read all");
  });

  it("sends one request per receipt one after the other, each to the AI chosen at the click, then reviews receipt by receipt", async () => {
    const info = (id: string): AiInfo => ({ id, label: `AI ${id}`, ready: true, vision: "yes" });
    const all = [info("aaaaaaaa"), info("bbbbbbbb")];
    const kept: Partial<Record<AiKind, string>> = {};
    const aiChoice: AiChoiceApi = {
      read: () => pickFor("receipt", all, "aaaaaaaa", kept.receipt),
      choose: (id) => void (kept.receipt = id),
    };
    const gates = [pending<ReadOutcome>(), pending<ReadOutcome>(), pending<ReadOutcome>()];
    let n = 0;
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(() => gates[n++].promise);
    const a = api({ aiChoice, readWithAi });
    await mount(a, "a.png", "b.png", "c.png");
    await flush();
    await act(() => {
      const s = g.root.querySelector<HTMLSelectElement>(".rz-bon-ki .rz-ki-wahl select")!;
      s.value = "bbbbbbbb";
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await tap(ALL);
    expect(head()).toContain("The AI is reading receipt 1 of 3");
    expect(readWithAi).toHaveBeenCalledTimes(1);
    // The choice changed elsewhere meanwhile does not matter: the AI of the click stays.
    kept.receipt = "aaaaaaaa";
    await act(async () => gates[0].done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(head()).toContain("receipt 2 of 3");
    expect(readWithAi).toHaveBeenCalledTimes(2);
    await act(async () => gates[1].done({ ok: true, draft: draft("b.png") }));
    await flush();
    expect(readWithAi).toHaveBeenCalledTimes(3);
    await act(async () => gates[2].done({ ok: true, draft: draft("c.png") }));
    await flush();
    await flush();
    expect(readWithAi.mock.calls.map((c) => [c[0].name, c[1]])).toEqual([
      ["a.png", "bbbbbbbb"],
      ["b.png", "bbbbbbbb"],
      ["c.png", "bbbbbbbb"],
    ]);
    // The review goes receipt by receipt, each with its own answer, and nothing more is sent.
    expect(head()).toContain("Receipt 1 of 3");
    expect(head()).toContain("a.png");
    await tap("Save");
    expect(head()).toContain("Receipt 2 of 3");
    expect(head()).toContain("b.png");
    await tap("Save");
    expect(head()).toContain("c.png");
    await tap("Save");
    expect(g.root.textContent).toContain("Saved: 3 · Skipped: 0 · Not readable: 0");
    expect(readWithAi).toHaveBeenCalledTimes(3);
    expect(a.readFile).toHaveBeenCalledTimes(3);
  });

  it("lays every answer at its own receipt even when a PDF stands between the pictures", async () => {
    const a = api({
      readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(async (s) => ({
        ok: true,
        draft: { ...draft(s.name), receipt: { ...draft().receipt, chain: `Store of ${s.name}` } },
      })),
    });
    await mount(a, "a.png", "b.pdf", "c.png");
    await flush();
    await tap("Read all 2 with my AI");
    expect(a.readWithAi).toHaveBeenCalledTimes(2);
    expect(g.root.querySelector<HTMLInputElement>("input")!.value).toBe("Store of a.png");
    await tap("Save");
    expect(head()).toContain("Receipt 2 of 3");
    expect(head()).toContain("b.pdf");
    expect(a.readWithAi).toHaveBeenCalledTimes(2);
    await tap("Save");
    expect(g.root.querySelector<HTMLInputElement>("input")!.value).toBe("Store of c.png");
  });

  it("lets a failed receipt keep its own offer, does not hold the others up, and counts right", async () => {
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(async (s) =>
      s.name === "b.png" ? { ok: false, message: "No answer in time." } : { ok: true, draft: draft(s.name) },
    );
    await mount(api({ readWithAi }), "a.png", "b.png", "c.png");
    await flush();
    await tap(ALL);
    expect(readWithAi).toHaveBeenCalledTimes(3);
    await tap("Save");
    expect(head()).toContain("Receipt 2 of 3");
    expect(g.root.textContent).toContain("No answer in time.");
    expect(btn("Read with my AI")).toBeDefined();
    expect(g.root.textContent).not.toContain("Read all");
    // A new click, a new request for this receipt only.
    await tap("Read with my AI");
    expect(readWithAi).toHaveBeenCalledTimes(4);
    expect(readWithAi.mock.calls[3][0].name).toBe("b.png");
    await tap("Skip");
    expect(head()).toContain("c.png");
    await tap("Save");
    expect(g.root.textContent).toContain("Saved: 2 · Skipped: 1 · Not readable: 0");
  });

  it("treats a request that throws as that receipt's failure, with its offer", async () => {
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(async (s) => {
      if (s.name === "a.png") throw new Error("boom");
      return { ok: true, draft: draft(s.name) };
    });
    await mount(api({ readWithAi }), "a.png", "b.png");
    await flush();
    await tap("Read all 2 with my AI");
    expect(readWithAi).toHaveBeenCalledTimes(2);
    expect(head()).toContain("Receipt 1 of 2");
    expect(btn("Read with my AI")).toBeDefined();
    await tap("Skip");
    await tap("Save");
    expect(g.root.textContent).toContain("Saved: 1 · Skipped: 1");
  });

  it("locks Back, Esc and the page while it goes, with a visible line", async () => {
    const wait = pending<ReadOutcome>();
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise);
    const s = await mount(api({ readWithAi }), "a.png", "b.png");
    await flush();
    await tap("Read all 2 with my AI");
    expect(g.root.textContent).toContain("The AI is still reading.");
    await s.esc();
    await act(async () => void back().click());
    expect(g.root.querySelector(".rz-bon-folge-ende")).toBeNull();
    expect(head()).toContain("receipt 1 of 2");
    await act(async () => wait.done({ ok: false, message: "x" }));
    await flush();
    expect(readWithAi).toHaveBeenCalledTimes(2);
  });

  it("stops after the request on its way: its answer is kept, no further request goes out", async () => {
    const wait = pending<ReadOutcome>();
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise);
    const a = api({ readWithAi });
    await mount(a, "a.png", "b.png", "c.png");
    await flush();
    await tap(ALL);
    await tap("Stop");
    expect(g.root.textContent).toContain("Stopping");
    expect(btn("Stop")!.disabled).toBe(true);
    await act(async () => wait.done({ ok: true, draft: draft("a.png") }));
    await flush();
    await flush();
    expect(readWithAi).toHaveBeenCalledTimes(1);
    expect(head()).toContain("Receipt 1 of 3");
    expect(head()).toContain("a.png");
    await tap("Save");
    // The next receipt is its own offer again, with the single click and with Read all for the rest.
    expect(head()).toContain("Receipt 2 of 3");
    expect(btn("Read all 2 with my AI")).toBeDefined();
    expect(readWithAi).toHaveBeenCalledTimes(1);
    await tap("Skip");
    await tap("Skip");
    expect(g.root.textContent).toContain("Saved: 1 · Skipped: 2");
    expect(readWithAi).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the page is left before the next request", async () => {
    const wait = pending<ReadOutcome>();
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise);
    await mount(api({ readWithAi }), "a.png", "b.png");
    await flush();
    await tap("Read all 2 with my AI");
    await act(() => render(null, g.root));
    await act(async () => wait.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(readWithAi).toHaveBeenCalledTimes(1);
  });
});

describe("what a run keeps, and leaving it", () => {
  it("keeps no bytes of a read receipt for later, and fetches them again at its turn", async () => {
    const big = new ArrayBuffer(1024);
    const d = { ...draft("a.png"), original: { name: "a.png", data: big, kind: "png" as const } };
    const held = lean({ ok: true, draft: d });
    expect(held.ok && held.original).toEqual({ name: "a.png", kind: "png" });
    expect(JSON.stringify(held, (_k, v: unknown) => (v instanceof ArrayBuffer ? "BYTES" : v))).not.toContain("BYTES");
    expect(held.ok && "original" in held.draft).toBe(false);
    // A failure holds only its message, not the source.
    const failed = lean({
      ok: false,
      message: "No.",
      aiSource: { name: "a.png", data: big, kind: "image", fileKind: "png" },
    });
    expect(failed).toEqual({ ok: false, message: "No." });
    if (!held.ok) throw new Error("held");
    const back = await restore(held, { name: "a.png", size: 3, read: async () => new ArrayBuffer(7) });
    expect(back.original?.data.byteLength).toBe(7);
  });

  it("starts one collection on a double click", async () => {
    const wait = pending<ReadOutcome>();
    const readWithAi = vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise);
    await mount(api({ readWithAi }), "a.png", "b.png");
    await flush();
    const b = btn("Read all 2 with my AI")!;
    await act(async () => {
      b.click();
      b.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(async () => wait.done({ ok: false, message: "x" }));
    await flush();
    expect(readWithAi).toHaveBeenCalledTimes(2);
  });

  const twoRead = async () => {
    const a = api();
    const s = await mount(a, "a.png", "b.png", "c.png");
    await flush();
    await tap(ALL);
    await flush();
    await flush();
    return { a, s };
  };
  it("asks before Back and Esc end the run while read answers wait, and keeps them on No", async () => {
    const { s } = await twoRead();
    expect(head()).toContain("Receipt 1 of 3");
    await act(async () => void back().click());
    expect(g.root.textContent).toContain("The AI has read more receipts that are not saved (2). End anyway?");
    expect(g.root.querySelector(".rz-bon-folge-ende")).toBeNull();
    await s.esc();
    expect(g.root.textContent).not.toContain("End anyway?");
    expect(head()).toContain("Receipt 1 of 3");
    await s.esc();
    expect(g.root.textContent).toContain("End anyway?");
    await tap("Keep checking");
    expect(g.root.textContent).not.toContain("End anyway?");
    await tap("Save");
    expect(head()).toContain("Receipt 2 of 3");
  });
  it("names the answers that were read and not saved in the summary after Yes, and holds nothing then", async () => {
    const { a } = await twoRead();
    await tap("Save");
    await act(async () => void back().click());
    expect(g.root.textContent).toContain("The AI has read more receipts that are not saved (1)");
    await tap("End");
    expect(g.root.querySelector(".rz-bon-folge-ende")).not.toBeNull();
    expect(g.root.textContent).toContain("Saved: 1 · Skipped: 2");
    expect(g.root.textContent).toContain("c.png: read by the AI, not saved");
    expect(a.readWithAi).toHaveBeenCalledTimes(3);
  });
  it("asks nothing where no answer waits", async () => {
    await mount(api(), "a.pdf", "b.pdf");
    await flush();
    await act(async () => void back().click());
    expect(g.root.textContent).not.toContain("End anyway?");
    expect(g.root.textContent).toContain("Skipped: 2");
  });
});
