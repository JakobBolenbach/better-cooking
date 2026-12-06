import { describe, expect, it } from "vitest";
import { buildMemory, propose } from "../src/receiptMatch";
import type { ReceiptLine } from "../src/receipts/types";

const line = (over: Partial<ReceiptLine>): ReceiptLine => ({
  name: "HAFERDRINK",
  totalCents: 129,
  pack: "",
  item: "",
  kind: "",
  ...over,
});

describe("what the review proposes for a line", () => {
  it("takes the earlier choice of the user for the same printed name at the same chain, the latest receipt first", () => {
    const memory = buildMemory([
      { chain: "REWE", date: "2026-10-01", lines: [line({ item: "Hafermilch", pack: "1 l" })] },
      { chain: "REWE", date: "2026-11-01", lines: [line({ item: "Haferdrink", pack: "750 ml" })] },
      { chain: "REWE", date: "2026-09-01", lines: [line({ item: "Alt", pack: "2 l" })] },
    ]);
    expect(propose(memory, "REWE", line({}))).toEqual({ item: "Haferdrink", packHint: "750 ml" });
  });

  it("does not carry a choice to another chain, and ignores case and spacing of the printed name", () => {
    const memory = buildmemoryOne();
    expect(propose(memory, "Penny", line({})).packHint).toBe("");
    expect(propose(memory, "rewe", line({ name: " haferdrink " })).packHint).toBe("1 l");
  });

  it("proposes nothing without an earlier choice (no guessed key), and nothing for a deposit or a row without a price", () => {
    const empty = buildMemory([]);
    expect(propose(empty, "REWE", line({ name: "BANANEN" }))).toEqual({ item: "", packHint: "" });
    expect(propose(empty, "REWE", line({ name: "PFAND", totalCents: undefined, depositCents: 25 }))).toEqual({
      item: "",
      packHint: "",
    });
    expect(propose(empty, "REWE", line({ name: "Rabatt", totalCents: undefined }))).toEqual({ item: "", packHint: "" });
  });

  it("skips lines the user left empty when building the memory", () => {
    expect(buildMemory([{ chain: "REWE", date: "2026-11-01", lines: [line({})] }]).size).toBe(0);
  });
});

function buildmemoryOne() {
  return buildMemory([{ chain: "REWE", date: "2026-11-01", lines: [line({ item: "Haferdrink", pack: "1 l" })] }]);
}
