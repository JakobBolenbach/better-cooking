import { describe, expect, it } from "vitest";
import {
  MARKER_HEAD,
  chainKnown,
  dedupOf,
  frontMatterOf,
  hasReceiptMarker,
  noteBody,
  noteText,
  readHead,
  readLines,
  receiptFileBase,
  safeChain,
  yearOf,
} from "../src/receiptNote";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { Receipt } from "../src/receipts/types";
import { PENNY_BON, REWE_BON } from "./receipts/fixtures";

function receipt(text = REWE_BON): Receipt {
  const r = readReceiptText(text);
  if (!r.ok) throw new Error(r.reason);
  return r.receipt;
}

describe("the marker", () => {
  it("is the first key of the front matter a new note starts with", () => {
    expect(MARKER_HEAD).toBe("---\nbetter-cooking: receipt\n---\n");
    expect(Object.keys(frontMatterOf(receipt(), { source: "pdf" }))[0]).toBe("better-cooking");
    expect(noteText(receipt(), "en").startsWith(MARKER_HEAD)).toBe(true);
  });

  it("is found in the head of a note, in any position and quoting, and nowhere else", () => {
    expect(hasReceiptMarker(noteText(receipt(), "de"))).toBe(true);
    expect(hasReceiptMarker("---\nchain: REWE\nbetter-cooking: 'receipt'\n---\n# x")).toBe(true);
    expect(hasReceiptMarker('---\nbetter-cooking: "receipt"\n---\n')).toBe(true);
    expect(hasReceiptMarker("---\nbetter-cooking: fetched-prices\n---\n")).toBe(false);
    expect(hasReceiptMarker("# Privat\nbetter-cooking: receipt\n")).toBe(false);
    expect(hasReceiptMarker("---\nnote: x\n---\nbetter-cooking: receipt\n")).toBe(false);
    expect(hasReceiptMarker("")).toBe(false);
    expect(readHead("---\nnever closed\n")).toBeNull();
  });
});

describe("names from untrusted text", () => {
  it("normalises a known chain to its display name", () => {
    expect(safeChain("rewe")).toBe("REWE");
    expect(safeChain(" PENNY ")).toBe("Penny");
    expect(chainKnown("Penny")).toBe(true);
    expect(chainKnown("Beispielmarkt")).toBe(false);
  });

  it("cuts anything else to letters, digits, space, dot and hyphen, at most 30 characters", () => {
    expect(safeChain("../../Bad|Name:#[x]\\y")).toBe("BadNamexy");
    expect(safeChain("Müller & Söhne Markt")).toBe("Müller Söhne Markt");
    expect(safeChain("a".repeat(50))).toHaveLength(30);
    expect(safeChain("..")).toBe("");
    expect(safeChain("[[Link]]")).toBe("Link");
  });
});

describe("dedup and file name", () => {
  it("hashes chain, date, time, total and line count and nothing else", () => {
    const r = receipt();
    expect(dedupOf(r)).toMatch(/^[0-9a-f]{16}$/);
    expect(dedupOf({ ...r, lines: r.lines.map((l) => ({ ...l, name: "other", item: "x" })) })).toBe(dedupOf(r));
    expect(dedupOf({ ...r, totalCents: r.totalCents + 1 })).not.toBe(dedupOf(r));
    expect(dedupOf({ ...r, time: "12:35" })).not.toBe(dedupOf(r));
    expect(dedupOf({ ...r, lines: r.lines.slice(1) })).not.toBe(dedupOf(r));
  });

  it("names a file date, chain and a short id that grows to 8 characters and then gets a counter", () => {
    const r = receipt();
    const d = "0123456789abcdef";
    expect(receiptFileBase(r, d, 0)).toBe("2026-12-04 REWE 012345");
    expect(receiptFileBase(r, d, 1)).toBe("2026-12-04 REWE 01234567");
    expect(receiptFileBase(r, d, 2)).toBe("2026-12-04 REWE 01234567 1");
    expect(yearOf(r)).toBe("2026");
  });
});

describe("front matter", () => {
  it("has plain values in the order of the ADR, without absent fields", () => {
    const fm = frontMatterOf(receipt(), { source: "pdf" });
    expect(Object.keys(fm)).toEqual([
      "better-cooking",
      "format",
      "chain",
      "date",
      "time",
      "total",
      "currency",
      "payment",
      "source",
      "parser",
      "check",
      "dedup",
    ]);
    expect(fm).toMatchObject({ total: 9.35, currency: "EUR", payment: "card", source: "pdf", check: "ok", format: 1 });
  });

  it("lists several payments, records the deposit, the difference and the original link", () => {
    const r = { ...receipt(), payment: ["card", "credit"] as Receipt["payment"], totalCents: 1000 };
    const fm = frontMatterOf(
      { ...r, lines: [...r.lines, { name: "PFAND", depositCents: 50, pack: "", item: "", kind: "" }] },
      {
        source: "text",
        original: "[[Anhänge/bon.pdf]]",
      },
    );
    expect(fm).toMatchObject({
      payment: ["card", "credit"],
      deposit: 0.5,
      source: "text",
      original: "[[Anhänge/bon.pdf]]",
    });
    expect(fm.check).toBe("-0.15");
  });

  it("has no time, deposit or original when there is none", () => {
    const r = { ...receipt(PENNY_BON), time: undefined };
    expect(Object.keys(frontMatterOf(r, { source: "pdf" }))).not.toEqual(
      expect.arrayContaining(["time", "deposit", "original"]),
    );
  });
});

describe("the Lines table", () => {
  it("is written in the note language and read back whole in either", () => {
    const r = receipt();
    for (const lang of ["en", "de"] as const) {
      const text = noteText(r, lang);
      expect(text).toContain(lang === "de" ? "## Positionen" : "## Lines");
      const back = readLines(text);
      expect(back).toEqual(r.lines.map((l) => ({ ...l, pack: l.pack, item: l.item })));
    }
  });

  it("writes the decimal separator of the note language", () => {
    expect(noteBody(receipt(), "en")).toContain("| KIWI GOLD | 4 | Stk | 0.79 | 3.16 |");
    expect(noteBody(receipt(), "de")).toContain("| KIWI GOLD | 4 | Stk | 0,79 | 3,16 |");
  });

  it("keeps what the user filled in", () => {
    const r = receipt();
    r.lines[0] = { ...r.lines[0], pack: "500 g", item: "Kiwi", kind: "regular" };
    expect(readLines(noteText(r, "en"))[0]).toMatchObject({ pack: "500 g", item: "Kiwi", kind: "regular" });
  });

  it("defuses a hostile printed name and escapes its pipes, and reads it back as printed", () => {
    const r = receipt();
    const hostile = "[[Evil]] | `x` ![[img]] <script> obsidian://open %%c%% a:: b";
    r.lines[0] = { ...r.lines[0], name: hostile };
    const text = noteText(r, "en");
    const row = text.split("\n").find((l) => l.includes("Evil"))!;
    expect(row).not.toContain("[[Evil]]");
    expect(row).not.toContain("obsidian://");
    expect(row).not.toContain("<script");
    expect(row).not.toContain("::");
    expect(hasReceiptMarker(text)).toBe(true);
    expect(readLines(text)).toHaveLength(r.lines.length);
    expect(readLines(text)[0].name).toContain("Evil");
  });

  it("starts a printed name that would be a list item, heading or table with an escape", () => {
    const r = receipt();
    r.lines[0] = { ...r.lines[0], name: "- hostile" };
    expect(readLines(noteText(r, "en"))[0].name).toBe("- hostile");
  });

  it("reads nothing from text without a table, and an unknown kind as empty", () => {
    expect(readLines("# x\n\nno table")).toEqual([]);
    const table = "| Name | Kind |\n| --- | --- |\n| a | whatever |\n";
    expect(readLines(table)).toEqual([]);
    const own = "| Printed name | Total | Kind |\n| --- | --- | --- |\n| a | 1,00 | whatever |\n";
    expect(readLines(own)).toEqual([{ name: "a", totalCents: 100, pack: "", item: "", kind: "" }]);
  });
});
