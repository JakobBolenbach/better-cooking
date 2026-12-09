import { describe, expect, it } from "vitest";
import {
  canBeRegular,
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
