// @vitest-environment jsdom
// The ways to the receipts (#510, ADR 0014 "History view"): the chip on the shopping list with the price comparison off, the button "Add a receipt" and the
// list of purchases on the purchase history, and the saved step of the page "Receipts". Invented receipts only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShoppingPage } from "../src/ui/shoppingPage";
import { ReceiptHistoryPage } from "../src/ui/receiptHistoryPage";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import { SavedStep } from "../src/ui/receiptSaved";
import { useShoppingUi } from "../src/ui/shoppingUi";
import { setLanguage } from "../src/i18n";
import type { ReceiptHistoryApi } from "../src/ui/receiptHistoryUi";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import type { HistoryNotes, HistoryReceipt } from "../src/receiptHistory";
import { readReceiptText } from "../src/receipts/readReceipt";
import { useGuide } from "./setupHarness";
import { REWE_BON } from "./receipts/fixtures";

const g = useGuide();
const buttons = () => [...g.root.querySelectorAll<HTMLButtonElement>("button")];
const byText = (t: string) => buttons().find((b) => b.textContent?.trim() === t);
const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
const tap = (el: Element | null | undefined) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });

function Shopping(p: { onReceipts?: () => void; onStores?: () => void; onPlan?: () => void }) {
  const ui = useShoppingUi(undefined);
  return h(ShoppingPage, {
    text: "# Shopping list\n\n- [ ] 1 l Milch\n",
    ui,
    onEdit: (() => Promise.resolve(true)) as never,
    onOpenNote: () => undefined,
    onBack: () => undefined,
    ...p,
  });
}

describe("the chip on the shopping list", () => {
  it("is there with the price comparison off (no Plan, no Stores) and opens the history", async () => {
    setLanguage("en");
    const onReceipts = vi.fn();
    g.root.classList.add("rz-app");
    await act(() => render(h(Shopping, { onReceipts }), g.root));
    const chip = g.root.querySelector<HTMLButtonElement>(".rz-ek-links .rz-knopf-klein");
    expect(chip?.textContent?.trim()).toBe("Purchase history");
    expect(chip?.querySelector("svg")).toBeTruthy();
    expect(byText("Stores & prices")).toBeUndefined();
    await tap(chip);
    expect(onReceipts).toHaveBeenCalledOnce();
  });

  it("is called Einkaufsverlauf in German, and without a way to the history there is no chip row", async () => {
    setLanguage("de");
    g.root.classList.add("rz-app");
    await act(() => render(h(Shopping, { onReceipts: () => undefined }), g.root));
    expect(g.root.querySelector(".rz-ek-links")?.textContent).toContain("Einkaufsverlauf");
    await act(() => render(h(Shopping, { onStores: undefined }), g.root));
    expect(g.root.querySelector(".rz-ek-links")).toBeNull();
    setLanguage("en");
  });
});

const rc = (date: string, totalCents: number, chain: string, path = `K/${date} ${chain}.md`): HistoryReceipt => ({
  path,
  chain,
  date,
  totalCents,
  depositCents: 0,
  lines: [{ name: "Apfel", totalCents, pack: "", item: "Apfel", kind: "" }],
});
const notes = (receipts: HistoryReceipt[]): HistoryNotes => ({
  receipts,
  unreadable: [],
  foreign: [],
  twice: [],
  possibleDoubles: [],
});
const historyApi = (n: HistoryNotes) =>
  ({
    heads: vi.fn(async () => n),
    bodies: vi.fn(async () => n),
    onChange: vi.fn(() => () => undefined),
    openNote: vi.fn(),
  }) satisfies ReceiptHistoryApi;
const history = async (a: ReceiptHistoryApi, onImport?: () => void) => {
  g.root.classList.add("rz-app");
  await act(() => render(h(ReceiptHistoryPage, { api: a, onBack: () => undefined, onImport }), g.root));
  await flush();
};

describe("the purchase history", () => {
  it("offers Add a receipt with and without receipts, as the one primary button", async () => {
    const onImport = vi.fn();
    await history(historyApi(notes([])), onImport);
    expect(g.root.querySelectorAll(".rz-knopf-haupt")).toHaveLength(1);
    await tap(byText("Add a receipt"));
    expect(onImport).toHaveBeenCalledOnce();
    await act(() => render(null, g.root));
    await history(historyApi(notes([rc("2026-12-04", 935, "REWE")])), onImport);
    expect(g.root.querySelectorAll(".rz-knopf-haupt")).toHaveLength(1);
    expect(byText("Add a receipt")).toBeTruthy();
    // Right under the intro, before the year total and the charts.
    const order = [".rz-knopf-haupt", ".rz-vl-summe", ".rz-vl-gruppe"].map((s) => g.root.querySelector(s)!);
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows Add a receipt at once, while the notes are still being read", async () => {
    const a = { ...historyApi(notes([])), heads: vi.fn(() => new Promise<never>(() => undefined)) };
    await history(a, () => undefined);
    expect(g.root.querySelector(".rz-vl-summe")).toBeNull();
    expect(byText("Add a receipt")).toBeTruthy();
  });

  it("labels every row with day, store, amount and what a tap does, and tells two purchases of a day apart by the time", async () => {
    const a = historyApi(
      notes([
        { ...rc("2026-12-04", 935, "REWE", "K/a.md"), time: "09:10" },
        { ...rc("2026-12-04", 410, "REWE", "K/b.md"), time: "17:45" },
        rc("2026-12-03", 100, "Penny"),
      ]),
    );
    await history(a, () => undefined);
    const rows = [...g.root.querySelectorAll<HTMLButtonElement>("button.rz-vl-bon")];
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
      "4 Dec 17:45, REWE, €4.10, open note",
      "4 Dec 09:10, REWE, €9.35, open note",
      "3 Dec, Penny, €1.00, open note",
    ]);
    expect(rows[0].textContent).toContain("17:45");
    expect(rows[2].textContent).not.toMatch(/\d\d:\d\d/);
  });

  it("lists the receipts of the year, newest first, with day, store and amount, and a tap opens the note", async () => {
    const a = historyApi(
      notes([
        rc("2026-03-05", 1000, "Penny"),
        rc("2026-12-04", 935, "REWE"),
        rc("2026-07-01", 2250, "Kaufland"),
        rc("2025-12-30", 777, "Lidl"),
      ]),
    );
    await history(a, () => undefined);
    const rows = [...g.root.querySelectorAll<HTMLButtonElement>("button.rz-vl-bon")];
    expect(rows.map((r) => r.textContent)).toEqual([
      "4 Dec" + "REWE" + "€9.35",
      "1 Jul" + "Kaufland" + "€22.50",
      "5 Mar" + "Penny" + "€10.00",
    ]);
    await tap(rows[1]);
    expect(a.openNote).toHaveBeenCalledWith("K/2026-07-01 Kaufland.md");
  });

  it("shows no list and no total for no receipts", async () => {
    await history(historyApi(notes([])), () => undefined);
    expect(g.root.querySelector("button.rz-vl-bon")).toBeNull();
  });
});

describe("the saved step", () => {
  const receipt = (() => {
    const r = readReceiptText(REWE_BON);
    if (!r.ok) throw new Error("fixture");
    return { ...r.receipt, date: "2026-12-04", totalCents: 935 };
  })();

  it("says what was saved instead of the path, and offers the note, another receipt and the history", async () => {
    setLanguage("en");
    const open = vi.fn();
    const another = vi.fn();
    const hist = vi.fn();
    await act(() =>
      render(
        h(SavedStep, {
          saved: { chain: "REWE", date: "2026-12-04", totalCents: 935 },
          path: "Priv/Receipts/2026/x.md",
          onOpenNote: open,
          onAnother: another,
          onHistory: hist,
        }),
        g.root,
      ),
    );
    expect(g.root.querySelector(".rz-hinweis-ok")?.textContent).toBe("Receipt saved: REWE, 4 Dec, €9.35");
    expect(g.root.textContent).not.toContain("Priv/");
    expect(buttons().map((b) => b.textContent?.trim())).toEqual(["Add another", "Open note", "Purchase history"]);
    await tap(byText("Open note"));
    expect(open).toHaveBeenCalledWith("Priv/Receipts/2026/x.md");
    await tap(byText("Purchase history"));
    expect(hist).toHaveBeenCalledOnce();
    await tap(byText("Add another"));
    expect(another).toHaveBeenCalledOnce();
  });

  it("is in German too, and has no history button without a way to it", async () => {
    setLanguage("de");
    await act(() =>
      render(
        h(SavedStep, {
          saved: { chain: "REWE", date: "2026-12-04", totalCents: 935 },
          path: "x.md",
          onOpenNote: () => undefined,
          onAnother: () => undefined,
        }),
        g.root,
      ),
    );
    // Intl writes a no-break space before the euro sign.
    expect(g.root.querySelector(".rz-hinweis-ok")?.textContent?.replace(/\u00a0/g, " ")).toBe(
      "Kassenbon gespeichert: REWE, 4. Dez., 9,35 €",
    );
    expect(buttons().map((b) => b.textContent?.trim())).toEqual(["Weiteren hinzufügen", "Notiz öffnen"]);
    setLanguage("en");
  });

  it("is what the page Receipts shows after Save, and the history button leads out", async () => {
    const save = vi.fn<ReceiptsApi["save"]>(async () => ({
      ok: true as const,
      chain: "REWE",
      date: "2026-12-04",
      totalCents: 935,
      path: "a/b.md",
      folder: "a",
    }));
    const api = {
      keepOriginalPreset: false,
      pickFromVault: vi.fn(async () => undefined),
      readFile: vi.fn(),
      aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "P", model: "m", unsure: false })),
      readWithAi: vi.fn(),
      readText: vi.fn(async () => ({
        ok: true as const,
        draft: { receipt, source: "text" as const, packHints: receipt.lines.map(() => "") },
      })),
      duplicate: vi.fn(async () => undefined),
      priceBookStop: vi.fn(async () => undefined),
      openNote: vi.fn(),
      save,
    } as unknown as ReceiptsApi;
    const onHistory = vi.fn();
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api, onBack: () => undefined, onHistory }), g.root));
    await act(async () => {
      [...g.root.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent?.trim() === "Paste the text of the receipt")!
        .click();
      await Promise.resolve();
    });
    await act(() => {
      const t = g.root.querySelector("textarea")!;
      t.value = REWE_BON;
      t.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tap(byText("Read text"));
    await tap(byText("Save"));
    expect(g.root.querySelector(".rz-hinweis-ok")?.textContent).toBe("Receipt saved: REWE, 4 Dec, €9.35");
    await tap(byText("Purchase history"));
    expect(onHistory).toHaveBeenCalledOnce();
    await tap(byText("Add another"));
    expect(byText("Choose from Obsidian")).toBeTruthy();
  });
});

describe("the import step", () => {
  it("shows a message and stops reading when the read itself throws", async () => {
    const api = {
      keepOriginalPreset: false,
      pickFromVault: vi.fn(async () => undefined),
      readFile: vi.fn(),
      aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "P", model: "m", unsure: false })),
      readWithAi: vi.fn(),
      readText: vi.fn(async () => {
        throw new Error("boom");
      }),
      duplicate: vi.fn(async () => undefined),
      priceBookStop: vi.fn(async () => undefined),
      openNote: vi.fn(),
      save: vi.fn(),
    } as unknown as ReceiptsApi;
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api, onBack: () => undefined }), g.root));
    await act(async () => {
      [...g.root.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent?.trim() === "Paste the text of the receipt")!
        .click();
      await Promise.resolve();
    });
    await act(() => {
      const t = g.root.querySelector("textarea")!;
      t.value = "x";
      t.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tap(byText("Read text"));
    expect(g.root.querySelector('[role="alert"]')).toBeTruthy();
    expect(byText("Reading…")).toBeUndefined();
  });
});
