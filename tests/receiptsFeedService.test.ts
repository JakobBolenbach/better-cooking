// Save with the price book feed (ADR 0014, part 6) on a fake vault: the rows go through a stop of the chain, the link names the saved note, ownership is
// decided by the marker of the note a link resolves to, hand rows are never changed, and a feed that fails leaves the saved receipt as it is.
// The bons are invented (tests/receipts/fixtures.ts).
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    extension: string;
    stat = { mtime: 1 };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

import type { Receipt } from "../src/receipts/types";
import type { FeedOutcome } from "../src/receiptsService";
import { parseStoresNote } from "../src/storesNote";
import { draftOf, setup } from "./receiptsHarness";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n" +
  "| REWE | REWE Süd | x |  |  | yes |\n\n## Prices\n\n" +
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const HAND = "| REWE Süd | Kiwi | | 0,59 € | 1 | | | 2026-11-01 | Kassenbon |";

/** The review's work: the Kiwi line with its pack and the Bananen line confirmed as regular price; the rest stays as read. */
function confirmed(r: Receipt, over: Partial<Receipt> = {}): Receipt {
  return {
    ...r,
    ...over,
    lines: r.lines.map((l) =>
      l.name === "KIWI GOLD"
        ? { ...l, item: "Kiwi", pack: "1", kind: "regular" as const }
        : l.name === "BANANEN"
          ? { ...l, item: "Banane", kind: "regular" as const }
          : l.name === "HAFERDRINK"
            ? { ...l, item: "Haferdrink", pack: "1 l", kind: "offer" as const }
            : l,
    ),
  };
}

const stores = (s: ReturnType<typeof setup>) => s.texts.get("Stores.md") ?? "";
const prices = (s: ReturnType<typeof setup>) => parseStoresNote(stores(s)).prices.map((p) => p.fields);
const fed = (o: { ok: boolean; fed?: FeedOutcome }) => (o.ok ? o.fed : undefined);

async function saveWith(s: ReturnType<typeof setup>, over: Partial<Receipt> = {}, feed = true) {
  const d = await draftOf(s);
  return s.service.save(d, confirmed(d.receipt, over), false, feed);
}

describe("Save with the price comparison off (ADR 0020)", () => {
  it("writes nothing to the Stores note, whatever the caller asks for", async () => {
    const s = setup({ "Stores.md": STORES });
    s.flags.shopExperimental = false;
    const out = await saveWith(s);
    expect(out.ok).toBe(true);
    expect(out.ok && out.fed).toBeUndefined();
    expect(prices(s)).toEqual([]);
  });
});

describe("Save with the price book box on", () => {
  it("writes a row per confirmed regular line through the stop, with the link to the saved note, and no row for the offer line", async () => {
    const s = setup({ "Stores.md": STORES });
    const out = await saveWith(s);
    expect(out.ok && fed(out)).toEqual({ added: 2, updated: 0, removed: 0, skipped: 0 });
    const base = out.ok ? out.path.replace(/^.*\//, "").replace(/\.md$/, "") : "";
    expect(prices(s)).toMatchObject([
      {
        store: "REWE Süd",
        item: "Kiwi",
        price: "0.79",
        amount: "1",
        seen: "2026-12-04",
        source: "receipt",
        note: base,
      },
      { store: "REWE Süd", item: "Banane", price: "2.49", amount: "per kg", seen: "2026-12-04", note: base },
    ]);
    expect(prices(s).every((p) => !p.from && !p.until)).toBe(true);
    expect(stores(s)).toContain(`receipt [[${base}]]`);
  });
  it("writes nothing to the Stores note when the box is off", async () => {
    const s = setup({ "Stores.md": STORES });
    const out = await saveWith(s, {}, false);
    expect(out.ok && out.fed).toBeUndefined();
    expect(stores(s)).toBe(STORES);
  });
  it("saves the receipt and writes no row when no stop of the chain is in use", async () => {
    const text = STORES.replace("| yes |", "| no |");
    const s = setup({ "Stores.md": text });
    const out = await saveWith(s);
    expect(out.ok && fed(out)).toMatchObject({ added: 0, noStop: true });
    expect(stores(s)).toBe(text);
  });
  it("saves the receipt and writes no row when there is no Stores note, and creates none", async () => {
    const s = setup();
    const out = await saveWith(s);
    expect(out.ok && fed(out)).toMatchObject({ noStop: true });
    expect([...s.texts.keys()].some((p) => /Stores|Läden/.test(p))).toBe(false);
  });
  it("keeps the saved receipt and reports the failure when the price book cannot be written", async () => {
    const s = setup({ "Stores.md": STORES });
    s.stores.feedReceipt = async () => {
      throw new Error("Disk full.");
    };
    const out = await saveWith(s);
    expect(out.ok && fed(out)).toEqual({ error: "Disk full." });
    expect(out.ok && s.texts.has(out.path)).toBe(true);
    expect(s.trashed).toEqual([]);
  });
});

describe("rows of earlier receipts and hand rows", () => {
  it("a later receipt replaces the rows of an earlier saved receipt, a hand row stays", async () => {
    const s = setup({ "Stores.md": STORES + HAND + "\n" });
    await saveWith(s);
    const later = await saveWith(s, { date: "2026-12-10" });
    expect(later.ok && fed(later)).toEqual({ added: 2, updated: 0, removed: 2, skipped: 0 });
    expect(prices(s).map((p) => [p.item, p.seen, p.note ? "receipt" : "hand"])).toEqual([
      ["Kiwi", "2026-11-01", "hand"],
      ["Kiwi", "2026-12-10", "receipt"],
      ["Banane", "2026-12-10", "receipt"],
    ]);
  });
  it("an older receipt never replaces the rows of a newer one", async () => {
    const s = setup({ "Stores.md": STORES });
    await saveWith(s, { date: "2026-12-10" });
    const before = stores(s);
    const older = await saveWith(s, { date: "2026-12-04" });
    expect(older.ok && fed(older)).toEqual({ added: 0, updated: 0, removed: 0, skipped: 2 });
    expect(stores(s)).toBe(before);
  });
  it("a hand typed link to a real receipt note makes the row the plugin's: the next receipt replaces it", async () => {
    const s = setup({ "Stores.md": STORES });
    const first = await saveWith(s, { date: "2026-12-01" });
    const base = first.ok ? first.path.replace(/^.*\//, "").replace(/\.md$/, "") : "";
    s.texts.set("Stores.md", STORES + `| REWE Süd | Quark | | 0,99 | 250 g | | | 2026-12-01 | receipt [[${base}]] |\n`);
    const hand = { name: "QUARK", item: "Quark", pack: "250 g", kind: "regular" as const };
    const d = await draftOf(s);
    const out = await s.service.save(
      d,
      {
        ...confirmed(d.receipt, { date: "2026-12-09" }),
        lines: [{ ...hand, totalCents: 89 }],
        totalCents: 89,
      },
      false,
      true,
    );
    expect(out.ok && fed(out)).toMatchObject({ added: 1, removed: 1 });
    expect(prices(s).map((p) => [p.item, p.price])).toEqual([["Quark", "0.89"]]);
  });
  it("a link to a note that is no receipt, or to no note, is a hand row and stays", async () => {
    const plain = "| REWE Süd | Kiwi | | 0,59 € | 1 | | | 2026-11-01 | receipt [[Shopping ideas]] |";
    const gone = "| REWE Süd | Kiwi | | 0,59 € | 1 | | | 2026-11-01 | receipt [[Deleted bon]] |";
    const s = setup({ "Stores.md": STORES + `${plain}\n${gone}\n`, "Shopping ideas.md": "# not a receipt\n" });
    const out = await saveWith(s);
    expect(out.ok && fed(out)).toMatchObject({ added: 2, removed: 0 });
    const rows = stores(s).split("\n");
    expect(rows).toContain(plain);
    expect(rows).toContain(gone);
  });
  it("a link to a receipt that was renamed (the text no longer resolves) is a hand row and stays", async () => {
    const s = setup({ "Stores.md": STORES });
    const first = await saveWith(s, { date: "2026-12-01" });
    const base = first.ok ? first.path.replace(/^.*\//, "").replace(/\.md$/, "") : "";
    const text = stores(s);
    const text2 = text.split(base).join("Old name of the bon");
    s.texts.set("Stores.md", text2);
    const out = await saveWith(s, { date: "2026-12-10" });
    expect(out.ok && fed(out)).toMatchObject({ removed: 0, added: 2 });
    expect(stores(s)).toContain("Old name of the bon");
  });
});
