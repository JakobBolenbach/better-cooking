import { describe, expect, it } from "vitest";
import {
  canBeRegular,
  headStartsOpen,
  lineProblems,
  lineStartsOpen,
  kindOf,
  markRegular,
  moneyCell,
  patchLine,
  qtyCell,
  receiptChanged,
  removeLine,
} from "../src/receiptEdit";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { Receipt } from "../src/receipts/types";
import { REWE_BON } from "./receipts/fixtures";

const bon = (): Receipt => {
  const r = readReceiptText(REWE_BON);
  if (!r.ok) throw new Error(r.reason);
  return r.receipt;
};

describe("the corrections of the review", () => {
  it("reads a money cell, an empty one as taken away, and text that is no amount as nothing", () => {
    expect(moneyCell("2,18")).toBe(218);
    expect(moneyCell("")).toBeNull();
    expect(moneyCell("abc")).toBeUndefined();
    expect(qtyCell("0,792")).toBe(0.792);
    expect(qtyCell(" ")).toBeNull();
    expect(qtyCell("0")).toBeUndefined();
  });

  it("changes one cell of one line and leaves the others", () => {
    const r = bon();
    const out = patchLine(r, 0, { totalCents: 400, pack: "500 g" });
    expect(out.lines[0]).toMatchObject({ name: "KIWI GOLD", totalCents: 400, pack: "500 g" });
    expect(out.lines.slice(1)).toEqual(r.lines.slice(1));
    expect(r.lines[0].totalCents).toBe(316);
  });

  it("takes a value away with undefined", () => {
    const out = patchLine(bon(), 0, { unitCents: undefined, qty: undefined });
    expect("unitCents" in out.lines[0]).toBe(false);
    expect("qty" in out.lines[0]).toBe(false);
  });

  it("ignores a line that is not there", () => {
    const r = bon();
    expect(patchLine(r, 99, { name: "x" })).toBe(r);
    expect(patchLine(r, -1, { name: "x" })).toBe(r);
  });

  it("removes a misread line", () => {
    const r = bon();
    const out = removeLine(r, 1);
    expect(out.lines).toHaveLength(r.lines.length - 1);
    expect(out.lines.map((l) => l.name)).not.toContain("HAFERDRINK");
  });

  it("confirms only the selected lines that can be a regular price", () => {
    const r = bon();
    const names = r.lines.map((l) => l.name);
    // 0 kiwi (plain), 1 oat drink (has a discount: an offer), 3 deposit
    const out = markRegular(r, new Set([0, 1, names.indexOf("PFAND EINWEG")]));
    expect(out.lines[0].kind).toBe("regular");
    expect(out.lines[1].kind).toBe("offer");
    expect(out.lines[names.indexOf("PFAND EINWEG")].kind).toBe("");
    expect(out.lines.filter((l) => l.kind === "regular")).toHaveLength(1);
  });

  it("never confirms a line the user did not select", () => {
    expect(markRegular(bon(), new Set()).lines.every((l) => l.kind !== "regular")).toBe(true);
  });

  it("knows which lines can be regular and reads a kind", () => {
    const [kiwi, oat] = bon().lines;
    expect(canBeRegular(kiwi)).toBe(true);
    expect(canBeRegular(oat)).toBe(false);
    expect([kindOf("regular"), kindOf("offer"), kindOf("x")]).toEqual(["regular", "offer", ""]);
  });
});

describe("receiptChanged", () => {
  it("is false for the receipt as read and for an equal copy, true after any correction", () => {
    const r = bon();
    expect(receiptChanged(r, r)).toBe(false);
    expect(receiptChanged(r, structuredClone(r))).toBe(false);
    expect(receiptChanged(r, patchLine(r, 0, { totalCents: 400 }))).toBe(true);
    expect(receiptChanged(r, removeLine(r, 0))).toBe(true);
    expect(receiptChanged(r, { ...r, chain: "Other" })).toBe(true);
  });

  it("does not depend on the order of the keys, and takes a missing field and an empty text as the same", () => {
    const r = bon();
    const shuffled = Object.fromEntries(Object.entries(r).reverse()) as Receipt;
    expect(receiptChanged(r, shuffled)).toBe(false);
    expect(receiptChanged({ ...r, time: undefined }, { ...r, time: "" })).toBe(false);
    expect(receiptChanged({ ...r, time: undefined }, { ...r, time: "12:00" })).toBe(true);
  });
});

describe("which lines of the review start open", () => {
  const ok = { name: "MILCH", qty: 4, unitCents: 79, totalCents: 316, pack: "", item: "", kind: "" as const };
  it("keeps a line that adds up closed", () => {
    expect(lineProblems(ok)).toEqual([]);
    expect(lineStartsOpen(ok)).toBe(false);
    expect(lineStartsOpen({ name: "KIWI", totalCents: 99, pack: "", item: "", kind: "" })).toBe(false);
  });
  it("opens a line without a printed name", () => {
    expect(lineProblems({ ...ok, name: "  " })).toEqual(["name"]);
  });
  it("does not flag a discount line of the bon's own (negative total, no name) and checks a deposit row with a quantity", () => {
    expect(lineProblems({ name: "", totalCents: -150, pack: "", item: "", kind: "" })).toEqual([]);
    expect(lineProblems({ name: "", totalCents: 150, pack: "", item: "", kind: "" })).toEqual(["name"]);
    const pfand = { name: "PFAND", qty: 6, unitCents: 25, depositCents: 150, pack: "", item: "", kind: "" as const };
    expect(lineProblems(pfand)).toEqual([]);
    expect(lineProblems({ ...pfand, depositCents: 100 })).toEqual(["sum"]);
    expect(lineStartsOpen({ name: "PFAND", depositCents: 25, pack: "", item: "", kind: "" })).toBe(false);
  });
  it("opens a line whose total is not quantity times unit price beyond one cent", () => {
    expect(lineProblems({ ...ok, totalCents: 317 })).toEqual([]);
    expect(lineProblems({ ...ok, totalCents: 320 })).toEqual(["sum"]);
    // a weight line rounds
    expect(lineProblems({ ...ok, qty: 0.792, unitCents: 399, totalCents: 316 })).toEqual([]);
  });
  it("counts the discount of the line into the expected total", () => {
    expect(lineProblems({ ...ok, discountCents: -20, totalCents: 296 })).toEqual([]);
    expect(lineProblems({ ...ok, discountCents: -20, totalCents: 316 })).toEqual(["sum"]);
  });
  it("opens the head when store, date or time is missing or does not read, not for the lines", () => {
    expect(headStartsOpen(bon())).toBe(false);
    expect(headStartsOpen({ ...bon(), chain: "" })).toBe(true);
    expect(headStartsOpen({ ...bon(), date: "" })).toBe(true);
    expect(headStartsOpen({ ...bon(), time: "99:99" })).toBe(true);
    expect(headStartsOpen({ ...bon(), lines: [] })).toBe(false);
  });
});
