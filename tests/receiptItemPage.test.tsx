// @vitest-environment jsdom
// The items of the page "Purchase history" (ADR 0014 "History view", part 10): the list of the year, the search, the view of one item over all years,
// back by the button and by the back the host calls for Esc, and the tap on a purchase. Invented receipts only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptHistoryPage } from "../src/ui/receiptHistoryPage";
import type { ReceiptHistoryApi } from "../src/ui/receiptHistoryUi";
import type { HistoryNotes, HistoryReceipt } from "../src/receiptHistory";
import type { ReceiptLine } from "../src/receipts/types";
import { useGuide } from "./setupHarness";

const g = useGuide();

const L = (name: string, totalCents: number, o: Partial<ReceiptLine> = {}): ReceiptLine => ({
  name,
  totalCents,
  pack: "",
  item: "",
  kind: "",
  ...o,
});
const r = (date: string, chain: string, lines: ReceiptLine[]): HistoryReceipt => ({
  path: `K/${date.slice(0, 4)}/${date} ${chain}.md`,
  chain,
  date,
  totalCents: lines.reduce((s, l) => s + (l.totalCents ?? 0), 0),
  depositCents: 0,
  lines,
});
const notes: HistoryNotes = {
  receipts: [
    r("2026-03-05", "REWE", [
      L("HAFERDRINK", 218, { item: "Haferdrink", qty: 2, unit: "Stk", pack: "1 l", kind: "offer" }),
      L("KIWI", 316, { item: "Kiwi", qty: 4, unit: "Stk", unitCents: 79 }),
    ]),
    r("2026-01-10", "Penny", [L("HAFERDRINK", 129, { item: "Haferdrink", pack: "1 l", kind: "regular" })]),
    r("2025-12-02", "Lidl", [
      L("HAFERDRINK", 139, { item: "Haferdrink", pack: "1 l" }),
      L("KAFFEE", 599, { item: "Kaffee" }),
    ]),
  ],
  unreadable: [],
  foreign: [],
  twice: [],
  possibleDoubles: [],
};

async function mount(extra: { registerBack?: (b: (() => void) | null) => void } = {}) {
  const a = {
    heads: vi.fn(async () => notes),
    bodies: vi.fn(async () => notes),
    onChange: vi.fn(() => () => undefined),
    openNote: vi.fn(),
  } satisfies ReceiptHistoryApi;
  g.root.classList.add("rz-app");
  await act(() =>
    render(h(ReceiptHistoryPage, { api: a, onBack: () => undefined, startYear: 2026, ...extra }), g.root),
  );
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
  return a;
}
const rows = () => [...g.root.querySelectorAll<HTMLButtonElement>("button[data-item]")];
const title = () => g.root.querySelector("h1")?.textContent;

describe("the items of the purchase history", () => {
  it("lists the items of the year, most purchases first, with the last unit price", async () => {
    await mount();
    expect(rows().map((b) => b.querySelector(".rz-vl-name")?.textContent)).toEqual(["Haferdrink", "Kiwi"]);
    expect(rows()[0].textContent).toContain("2 purchases");
    expect(rows()[0].textContent).toMatch(/1[.,]09/);
    // Coffee was bought in 2025 only.
    expect(g.root.textContent).not.toContain("Kaffee");
  });

  it("filters by the search, with a message when nothing matches", async () => {
    await mount();
    const input = g.root.querySelector<HTMLInputElement>('.rz-suche input[type="search"]')!;
    await act(() => {
      input.value = "kiw";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(rows().map((b) => b.dataset.item)).toHaveLength(1);
    await act(() => {
      input.value = "zzz";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(rows()).toHaveLength(0);
    expect(g.root.textContent).toContain("No item matches the search.");
  });

  it("opens an item over all years and goes back with the button", async () => {
    const a = await mount();
    await act(() => rows()[0].click());
    expect(title()).toBe("Haferdrink");
    expect(g.root.querySelector(".rz-vl-summe")).toBeNull();
    // All three purchases, newest first, the older year too; the offer is marked.
    const buys = [...g.root.querySelectorAll<HTMLButtonElement>("button.rz-art-kauf")];
    expect(buys).toHaveLength(3);
    expect(buys[0].textContent).toContain("REWE");
    expect(buys[0].querySelector(".rz-art-angebot")?.textContent).toBe("Offer");
    expect(buys[2].textContent).toContain("Lidl");
    const facts = g.root.querySelector(".rz-art-fakten")?.textContent ?? "";
    expect(facts).toMatch(/Lowest[\s\S]*1[.,]09/);
    expect(facts).toMatch(/Highest[\s\S]*1[.,]39/);
    expect(g.root.querySelector("svg.rz-art-verlauf")?.getAttribute("role")).toBe("img");
    await act(() => buys[1].click());
    expect(a.openNote).toHaveBeenCalledWith("K/2026/2026-01-10 Penny.md");
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label^="Back to"]')!.click());
    expect(title()).toBe("Purchase history");
    expect(rows()).toHaveLength(2);
    // The focus returns to the row that was opened.
    expect(document.activeElement).toBe(rows()[0]);
  });

  it("tells the host how Esc goes back while an item is open", async () => {
    const register = vi.fn();
    await mount({ registerBack: register });
    expect(register).not.toHaveBeenCalled();
    await act(() => rows()[0].click());
    const back = register.mock.calls.at(-1)?.[0] as () => void;
    expect(typeof back).toBe("function");
    await act(() => back());
    expect(title()).toBe("Purchase history");
    expect(register.mock.calls.at(-1)?.[0]).toBeNull();
  });
});
