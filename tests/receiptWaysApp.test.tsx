// @vitest-environment jsdom
// The ways to the receipts in the whole view (#510): the chip is on the shopping list with the price comparison off, and the way
// shopping list, history, Add a receipt, saved, Purchase history, Back does not loop between the two pages.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { act } from "preact/test-utils";
import { useGuide } from "./setupHarness";
import { readReceiptText } from "../src/receipts/readReceipt";
import { REWE_BON } from "./receipts/fixtures";

const g = useGuide();
const title = () => g.root.querySelector("h1")?.textContent;
const byText = (t: string) =>
  [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === t);
const tap = (t: string) =>
  act(async () => {
    byText(t)!.click();
    await new Promise((r) => setTimeout(r, 0));
  });
const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });

const history = {
  heads: async () => ({ receipts: [], unreadable: [], foreign: [], twice: [], possibleDoubles: [] }),
  bodies: async () => ({ receipts: [], unreadable: [], foreign: [], twice: [], possibleDoubles: [] }),
  onChange: () => () => undefined,
  openNote: vi.fn(),
};
const read = readReceiptText(REWE_BON);
const receipts = {
  keepOriginalPreset: false,
  pickFromVault: async () => undefined,
  readFile: async () => undefined,
  aiInfo: () => ({ state: "ready" as const, provider: "P", model: "m", unsure: false }),
  readText: async () => ({
    ok: true,
    draft: { receipt: read.ok ? read.receipt : undefined, source: "text", packHints: [] },
  }),
  duplicate: async () => undefined,
  priceBookStop: async () => undefined,
  openNote: vi.fn(),
  save: async () => ({
    ok: true,
    path: "a/b.md",
    folder: "a",
    chain: "REWE",
    date: "2026-12-04",
    totalCents: 935,
  }),
};
const mountShopping = (priceComparison: boolean) =>
  g.mount({
    priceComparison,
    start: { page: "shopping" },
    shopping: "# Shopping list\n\n- [ ] 1 l Milch\n",
    receiptHistory: history,
    receipts,
  } as never);

describe("the chip to the purchase history", () => {
  it("is on the shopping list with the price comparison off, and opens the history", async () => {
    await mountShopping(false);
    expect(byText("Plan")).toBeUndefined();
    expect(byText("Stores & prices")).toBeUndefined();
    await tap("Purchase history");
    await flush();
    expect(title()).toBe("Purchase history");
  });

  it("does not loop: Add a receipt, save, Purchase history, then Back leads to the shopping list", async () => {
    await mountShopping(false);
    await tap("Purchase history");
    await flush();
    await tap("Add a receipt");
    expect(title()).toBe("Receipts");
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
    await tap("Read text");
    await tap("Save");
    expect(g.root.textContent).toContain("Receipt saved: REWE");
    // The button of the saved step, not the Back button, which carries the same name on a wide layout.
    await act(async () => {
      g.root.querySelector<HTMLButtonElement>(".rz-bon-wahl .rz-knopf:last-child")!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    await flush();
    expect(title()).toBe("Purchase history");
    await act(() => void g.root.querySelector<HTMLButtonElement>("button.rz-zurueck-seite")?.click());
    expect(title()).toBe("Shopping list");
  });
});
