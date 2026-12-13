// @vitest-environment jsdom
// The run of the receipts page belongs to the open view (issue #601), the guards: what an older run, a read of the import step or a save started cannot do to a newer one, and files dropped meanwhile. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { ReceiptSession, runHint } from "../src/receiptSession";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import type { ReadOutcome } from "../src/receiptsService";
import { draft, later, api, file, flush, btn, tap, head, show, leave, g } from "./receiptRunKit";

describe("a new run or the end of the run while a collect goes on", () => {
  const collecting = async (names: string[]) => {
    const s = new ReceiptSession();
    const first = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => first.promise) });
    await show(s, a, names);
    await flush();
    await tap("Read all 3 with my AI");
    return { s, a, first };
  };
  it("sends no further request after the run was reset, and keeps nothing for the next run", async () => {
    const { s, a, first } = await collecting(["a.png", "b.png", "c.png"]);
    s.setStep({ kind: "import" });
    await act(async () => first.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    expect(s.run.state.held).toBe(0);
  });
  it("is not carried into a run that starts meanwhile: its answers are not taken, and no second request runs before the old one returned", async () => {
    const { s, a, first } = await collecting(["a.png", "b.png", "c.png"]);
    s.setStep({ kind: "batch", files: [file("x.png"), file("y.png")], rest: [] });
    await flush();
    // The old request is still running: no second paid request can start from the new run (one at a time, ADR 0014), and the new run cannot skip or stop.
    expect(s.run.lock()).toBeUndefined();
    await tap("Read only this receipt");
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    await act(async () => first.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    const free = s.run.lock();
    expect(free).toBeDefined();
    if (free) s.run.unlock(free);
    expect(s.run.state.held).toBe(0);
    expect(s.run.state.phase.kind).toBe("offer");
    expect(head()).toContain("x.png");
  });
  it("does not take the answer of the single read of an earlier run, and ends it when the view closes", async () => {
    const s = new ReceiptSession();
    const wait = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise) });
    await show(s, a, ["a.png", "b.png"]);
    await flush();
    await tap("Read only this receipt");
    s.dispose();
    await act(async () => wait.done({ ok: true, draft: draft("a.png") }));
    await flush();
    expect(s.run.state.phase.kind).not.toBe("review");
    expect(runHint(s)).toBeUndefined();
  });
});

describe("the read of the import step", () => {
  const aiSource = { name: "p.png", data: new ArrayBuffer(4), kind: "image" as const, fileKind: "png" as const };
  it("is not taken by a run that started meanwhile, and ends when the view closes", async () => {
    const s = new ReceiptSession();
    s.setImport({ pending: aiSource });
    const wait = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise) });
    await show(s, a);
    await tap("Read with my AI");
    expect(runHint(s)).toBe("The AI is reading a receipt");
    // A second paid request is not possible while it goes, from anywhere in the view.
    expect(s.run.lock()).toBeUndefined();
    s.setStep({ kind: "batch", files: [file("x.png")], rest: [] });
    await act(async () => wait.done({ ok: true, draft: draft("p.png") }));
    await flush();
    expect(s.get().step.kind).toBe("batch");
    expect(s.run.state.phase.kind).not.toBe("review");
    expect(s.get().imp.busy).toBe(false);
  });
  it("is dropped when the view closes", async () => {
    const s = new ReceiptSession();
    s.setImport({ pending: aiSource });
    const wait = later<ReadOutcome>();
    const a = api({ readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(() => wait.promise) });
    await show(s, a);
    await tap("Read with my AI");
    s.dispose();
    await act(async () => wait.done({ ok: true, draft: draft("p.png") }));
    await flush();
    expect(s.get().step.kind).toBe("import");
  });
  it("does not take files dropped while a run or a read is open, and says so", async () => {
    const s = new ReceiptSession();
    const a = api();
    await show(s, a, ["a.png", "b.png"]);
    await leave();
    const taken = vi.fn(() => [file("d1.png"), file("d2.png")]);
    await show(s, a, undefined, taken);
    expect(taken).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector("[role=alert]")?.textContent).toContain("A run is still open");
    expect(head()).toContain("a.png");
    await leave();
    await show(s, a, undefined, () => undefined);
    expect(head()).toContain("a.png");
    expect(g.root.querySelector("[role=alert]")).toBeNull();
  });
});

describe("saving in a review", () => {
  it("is one at a time for the view, also after the page was shown again, and leaves no finished page behind", async () => {
    const s = new ReceiptSession();
    const wait = later<{ ok: true; chain: string; date: string; totalCents: number; path: string; folder: string }>();
    const a = api({ save: vi.fn(() => wait.promise) as unknown as ReceiptsApi["save"] });
    s.setStep({ kind: "review", draft: draft(), n: 0 });
    await show(s, a);
    await tap("Save");
    expect(a.save).toHaveBeenCalledTimes(1);
    await leave();
    await show(s, a);
    await flush();
    expect(btn("Save")?.disabled ?? true).toBe(true);
    expect(await s.save(async () => ({ ok: false, message: "x" }), draft())).toBeUndefined();
    await leave();
    await act(async () =>
      wait.done({ ok: true, chain: "REWE", date: "2026-12-04", totalCents: 935, path: "R/x.md", folder: "R" }),
    );
    await flush();
    // The receipt is saved; the page does not come back on a "saved" step that nobody asked for.
    expect(s.get().step.kind).toBe("import");
    expect(s.get().saving).toBeUndefined();
  });
});

describe("Skip of an earlier turn", () => {
  it("does nothing once the run has moved on", async () => {
    const s = new ReceiptSession();
    await show(s, api(), ["a.png", "b.png", "c.png"]);
    await flush();
    const old = s.run.turn;
    s.run.skip(old);
    await flush();
    expect(s.run.state.index).toBe(1);
    s.run.skip(old);
    expect(s.run.state.index).toBe(1);
  });
});

describe("files dropped on the purchase history", () => {
  it("open once: after the review is left the import step is empty and the file was read exactly once", async () => {
    const s = new ReceiptSession();
    const a = api({ readFile: vi.fn(async () => ({ ok: true as const, draft: draft() })) });
    await show(s, a, undefined, () => [file("d.pdf")]);
    await flush();
    expect(btn("Save")).toBeDefined();
    await act(async () => void g.root.querySelector<HTMLElement>(".rz-ue-kopf button")!.click());
    await flush();
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
    expect(btn("Save")).toBeUndefined();
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("clear the warning of a refused drop with the next step change", async () => {
    const s = new ReceiptSession();
    const a = api({ readFile: vi.fn(async () => ({ ok: true as const, draft: draft() })) });
    s.setStep({ kind: "review", draft: draft(), n: 0 });
    await show(s, a, undefined, () => [file("d.pdf")]);
    expect(g.root.querySelector("[role=alert]")).not.toBeNull();
    await act(async () => void g.root.querySelector<HTMLElement>(".rz-ue-kopf button")!.click());
    await flush();
    expect(g.root.querySelector("[role=alert]")).toBeNull();
    expect(a.readFile).not.toHaveBeenCalled();
  });
});
