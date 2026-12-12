import { describe, expect, it } from "vitest";
import { BATCH_MAX, countResults, endRun, limitFiles, type BatchResult } from "../src/receiptBatch";
import type { PickedFile } from "../src/ui/receiptsUi";

const files = (n: number): PickedFile[] =>
  Array.from({ length: n }, (_, i) => ({ name: `bon-${i + 1}.pdf`, size: 1, read: async () => new ArrayBuffer(1) }));

describe("the files of one run of several receipts", () => {
  it("takes them all up to the cap", () => {
    expect(limitFiles(files(5))).toMatchObject({ left: 0 });
    expect(limitFiles(files(BATCH_MAX)).take).toHaveLength(BATCH_MAX);
  });
  it("keeps the first ones over the cap and counts the others", () => {
    const r = limitFiles(files(BATCH_MAX + 3));
    expect(r.take).toHaveLength(BATCH_MAX);
    expect(r.take[0].name).toBe("bon-1.pdf");
    expect(r.left).toBe(3);
  });
  it("reads none of their bytes", () => {
    let read = 0;
    const f = [{ name: "a.pdf", size: 1, read: async () => (read++, new ArrayBuffer(1)) }];
    limitFiles(f);
    expect(read).toBe(0);
  });
});

describe("the summary of a run", () => {
  const done: BatchResult[] = [
    { name: "a.pdf", verdict: "saved", saved: { chain: "REWE", date: "2026-12-04", totalCents: 935, path: "x.md" } },
    { name: "b.png", verdict: "skipped" },
    { name: "c.txt", verdict: "unreadable", message: "no" },
    { name: "d.pdf", verdict: "saved", saved: { chain: "Penny", date: "2026-12-05", totalCents: 100, path: "y.md" } },
  ];
  it("counts each kind", () => {
    expect(countResults(done)).toEqual({ saved: 2, skipped: 1, unreadable: 1 });
    expect(countResults([])).toEqual({ saved: 0, skipped: 0, unreadable: 0 });
  });
  it("ends a run early: the rest is skipped with the reason, nothing is lost", () => {
    const r = endRun(done.slice(0, 1), files(3), 1, "stopped");
    expect(r.map((x) => x.verdict)).toEqual(["saved", "skipped", "skipped"]);
    expect(r[1]).toEqual({ name: "bon-2.pdf", verdict: "skipped", message: "stopped" });
    expect(endRun(done, files(4), 4, "stopped")).toEqual(done);
  });
});
