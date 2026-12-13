// @vitest-environment jsdom
// The run of the receipts page belongs to the open view (issue #601): it survives the page being left and shown again, late answers land on the right receipt,
// Stop works after the page came back, the hint tells that a run goes on, and closing the view ends it. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptSession, runHint } from "../src/receiptSession";
import { Store } from "../src/runStore";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import { GENERIC_PARSER } from "../src/receipts/genericLayout";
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
const later = <T,>() => {
  let done!: (v: T) => void;
  const promise = new Promise<T>((r) => (done = r));
  return { promise, done };
};
function api(over: Partial<ReceiptsApi> = {}) {
  return {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(async (f: { name: string }) => picture(f.name)),
    aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false })),
    readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(async (s) => ({ ok: true, draft: draft(s.name) })),
    readText: vi.fn(),
    duplicate: vi.fn(async () => undefined),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    save: vi.fn(),
    ...over,
  };
}
const file = (name: string) => ({ name, size: 3, read: async () => new ArrayBuffer(3) });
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
/** The page shown, and left again (the sub page of another page replaces it). */
const show = (s: ReceiptSession, a: ReceiptsApi, names?: string[]) =>
  act(() =>
    render(h(ReceiptsPage, { api: a, session: s, onBack: () => undefined, startFiles: names?.map(file) }), g.root),
  );
const leave = () => act(() => render(h("p", {}, "recipes"), g.root));

describe("the store", () => {
  it("tells its subscribers about every change, until they stop", () => {
    const s = new Store({ n: 0 });
    const seen: number[] = [];
    const stop = s.subscribe(() => seen.push(s.get().n));
    s.patch({ n: 1 });
    stop();
    s.patch({ n: 2 });
    expect(seen).toEqual([1]);
    expect(s.get().n).toBe(2);
  });
});

describe("a run that survives the page", () => {
  it("shows the same progress after the page was left and shown again, and the answers land on their receipts", async () => {
    const s = new ReceiptSession();
    const first = later<ReadOutcome>();
    const a = api({
      readWithAi: vi.fn<ReceiptsApi["readWithAi"]>((src) =>
        src.name === "a.png" ? first.promise : Promise.resolve({ ok: true, draft: draft(src.name) }),
      ),
    });
    await show(s, a, ["a.png", "b.png", "c.png"]);
    await flush();
    await tap("Read all 3 with my AI");
    expect(head()).toContain("The AI is reading receipt 1 of 3");
    expect(runHint(s)).toBe("The AI is reading receipt 1 of 3");
    await leave();
    expect(g.root.textContent).toBe("recipes");
    // The answer comes while the page is gone: the next request goes out all the same.
    await act(async () => first.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(a.readWithAi).toHaveBeenCalledTimes(3);
    expect(runHint(s)).toBe("Receipts waiting for your review: 2");
    await show(s, a);
    await flush();
    expect(head()).toContain("Receipt 1 of 3");
    expect(head()).toContain("a.png");
    expect(btn("Save")).toBeDefined();
    expect(s.run.turn).toBeGreaterThan(0);
  });

  it("keeps Stop working after the page came back, and the request on its way ends it", async () => {
    const s = new ReceiptSession();
    const first = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => first.promise) });
    await show(s, a, ["a.png", "b.png", "c.png"]);
    await flush();
    await tap("Read all 3 with my AI");
    await leave();
    await show(s, a);
    expect(head()).toContain("The AI is reading receipt 1 of 3");
    await tap("Stop");
    expect(g.root.textContent).toContain("Stopping");
    await act(async () => first.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    expect(head()).toContain("Receipt 1 of 3");
    expect(btn("Save")).toBeDefined();
  });

  it("holds the answer of the receipt alone that came while the page was gone, for the right receipt", async () => {
    const s = new ReceiptSession();
    const wait = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise) });
    await show(s, a, ["a.png", "b.png"]);
    await flush();
    await tap("Read only this receipt");
    expect(btn("Skip")!.disabled).toBe(true);
    await leave();
    await show(s, a);
    // The page shown again still says the request is on its way, and Skip does nothing meanwhile.
    expect(btn("Skip")!.disabled).toBe(true);
    await tap("Skip");
    expect(head()).toContain("a.png");
    await act(async () => wait.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(head()).toContain("Receipt 1 of 2");
    expect(head()).toContain("a.png");
    expect(btn("Save")).toBeDefined();
  });

  it("does not take an answer for a turn that has moved on", async () => {
    const s = new ReceiptSession();
    const wait = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise) });
    await show(s, a, ["a.png", "b.png"]);
    await flush();
    await tap("Read only this receipt");
    s.run.aiBusy = false;
    const at = s.run.turn;
    s.run.finish({ name: "a.png", verdict: "skipped" }, at);
    await flush();
    await act(async () => wait.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(head()).toContain("Receipt 2 of 2");
    expect(head()).toContain("b.png");
    expect(btn("Save")).toBeUndefined();
  });

  it("does not discard a run by leaving the page; Back on the page still asks about read answers", async () => {
    const s = new ReceiptSession();
    const a = api();
    await show(s, a, ["a.png", "b.png"]);
    await flush();
    await tap("Read all 2 with my AI");
    await leave();
    await show(s, a);
    await flush();
    expect(s.run.state.held).toBe(1);
    await act(async () => void g.root.querySelector<HTMLElement>(".rz-ue-kopf button")!.click());
    expect(g.root.querySelector("[role=alertdialog]")).not.toBeNull();
    await tap("End");
    expect(g.root.querySelector(".rz-bon-folge-ende")).not.toBeNull();
    expect(runHint(s)).toBeUndefined();
  });
});

describe("the end of a run", () => {
  it("is cleared when the view closes, and a request on its way is dropped", async () => {
    const s = new ReceiptSession();
    const wait = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise) });
    await show(s, a, ["a.png", "b.png"]);
    await flush();
    await tap("Read all 2 with my AI");
    s.dispose();
    await leave();
    wait.done({ ok: true, draft: draft("a.png") });
    await flush();
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    expect(s.get().step.kind).toBe("import");
    expect(runHint(s)).toBeUndefined();
    expect(s.run.state.held).toBe(0);
  });

  it("is cleared when the summary is left for another receipt", async () => {
    const s = new ReceiptSession();
    await show(s, api(), ["a.png", "b.png"]);
    await flush();
    await tap("Skip");
    await tap("Skip");
    await tap("Add another");
    expect(s.get().step.kind).toBe("import");
    expect(s.run.state.results).toEqual([]);
    expect(s.run.files).toEqual([]);
  });
});

describe("the hint of a run", () => {
  it("names a single read on its way and a review that waits, and nothing for an idle page", () => {
    const s = new ReceiptSession();
    expect(runHint(s)).toBeUndefined();
    s.setImport({ busy: true });
    expect(runHint(s)).toBe("The AI is reading a receipt");
    s.setStep({ kind: "review", draft: draft(), n: 0 });
    expect(runHint(s)).toBe("A receipt is waiting for your review");
    s.setStep({ kind: "import" });
    expect(runHint(s)).toBeUndefined();
  });
});

describe("a finished piece of work", () => {
  it("is not shown again: the page starts at the import after the summary was left", async () => {
    const s = new ReceiptSession();
    await show(s, api(), ["a.png"]);
    await flush();
    await tap("Skip");
    expect(g.root.querySelector(".rz-bon-folge-ende")).not.toBeNull();
    await leave();
    expect(s.get().step.kind).toBe("import");
    await show(s, api());
    expect(g.root.querySelector(".rz-bon-folge-ende")).toBeNull();
  });
});

describe("the review keeps what the user did", () => {
  const lines = () => g.root.querySelectorAll("li.rz-bon-zeile").length;
  it("shows the corrected receipt again after the page was left and shown again", async () => {
    const s = new ReceiptSession();
    const a = api({ readFile: vi.fn(async () => ({ ok: true as const, draft: draft() })) });
    await show(s, a, ["a.pdf", "b.pdf"]);
    await flush();
    const before = lines();
    await act(async () => void g.root.querySelector<HTMLButtonElement>('button[aria-label^="Remove line"]')!.click());
    expect(lines()).toBe(before - 1);
    await leave();
    await show(s, a);
    await flush();
    expect(lines()).toBe(before - 1);
    // The leave logic knows the receipt was corrected: Skip asks before it throws the corrections away.
    await tap("Skip");
    expect(head()).toContain("Receipt 1 of 2");
  });
});

describe("the AI read of the same file in a review", () => {
  const again = (): ReceiptDraft => {
    const d = draft();
    return {
      ...d,
      source: "pdf",
      receipt: { ...d.receipt, parser: GENERIC_PARSER, totalCents: d.receipt.totalCents + 100 },
      original: { name: "a.pdf", data: new ArrayBuffer(4), kind: "pdf" },
    };
  };
  it("is still shown as running after the page came back, a second click is not possible, and the answer lands on its receipt", async () => {
    const s = new ReceiptSession();
    const wait = later<ReadOutcome>();
    const a = api({
      readFile: vi.fn(async () => ({ ok: true as const, draft: again() })),
      readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise),
    });
    await show(s, a, ["a.pdf", "b.pdf"]);
    await flush();
    await tap("Read with my AI");
    expect(btn("Skip")!.disabled).toBe(true);
    await leave();
    await show(s, a);
    await flush();
    expect(btn("Skip")!.disabled).toBe(true);
    expect(btn("Read with my AI")?.disabled ?? true).toBe(true);
    await s.readAgain(
      a,
      s.run.state.phase.kind === "review" ? s.run.state.phase.draft : again(),
      { name: "a.pdf", data: new ArrayBuffer(4), kind: "pdf", fileKind: "pdf" },
      undefined,
      () => undefined,
    );
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    await act(async () => wait.done({ ok: true, draft: draft() }));
    await flush();
    expect(head()).toContain("Receipt 1 of 2");
    expect(btn("Skip")!.disabled).toBe(false);
  });
});
