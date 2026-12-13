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

const listeners: (() => void)[] = [];
async function mount(extra: { registerBack?: (b: (() => void) | null) => void } = {}, data: HistoryNotes = notes) {
  listeners.length = 0;
  const heads = { ...data, receipts: data.receipts.map(({ lines: _l, ...x }) => x) };
  const a = {
    heads: vi.fn(async () => heads),
    bodies: vi.fn(async () => data),
    onChange: vi.fn((f: () => void) => (listeners.push(f), () => undefined)),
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
    expect(buys[0].querySelector(".rz-marke")?.textContent).toBe("Offer");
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

  it("keeps the open item and the search while the notes are read again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let release: () => void = () => undefined;
      const a = await mount();
      const input = g.root.querySelector<HTMLInputElement>('.rz-suche input[type="search"]')!;
      await act(() => {
        input.value = "hafer";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(() => rows()[0].click());
      const back = g.root.querySelector<HTMLButtonElement>('button[aria-label^="Back to"]')!;
      back.focus();
      // A note changed: the heads come first (no tables), the bodies a moment later.
      a.bodies.mockImplementationOnce(() => new Promise((res) => (release = () => res(notes))));
      await act(() => {
        listeners.forEach((f) => f());
        vi.advanceTimersByTime(500);
      });
      await act(async () => {
        for (let i = 0; i < 5; i++) await Promise.resolve();
      });
      expect(title()).toBe("Haferdrink");
      expect(g.root.querySelectorAll("button.rz-art-kauf")).toHaveLength(3);
      await act(async () => {
        release();
        for (let i = 0; i < 5; i++) await Promise.resolve();
      });
      expect(title()).toBe("Haferdrink");
      await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label^="Back to"]')!.click());
      // The search was kept, and the focus is on the row.
      expect(g.root.querySelector<HTMLInputElement>('.rz-suche input[type="search"]')?.value).toBe("hafer");
      expect(document.activeElement).toBe(rows()[0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes an item that is gone after a full read", async () => {
    const a = await mount();
    await act(() => rows()[0].click());
    expect(title()).toBe("Haferdrink");
    a.bodies.mockImplementationOnce(async () => ({
      ...notes,
      receipts: [r("2026-03-06", "REWE", [L("KIWI", 100, { item: "Kiwi" })])],
    }));
    await act(() => listeners.forEach((f) => f()));
    await act(async () => {
      await new Promise((res) => setTimeout(res, 500));
    });
    expect(title()).toBe("Purchase history");
  });

  it("puts the focus on the search field when the item vanished and its row is not in the list", async () => {
    const a = await mount();
    await act(() => rows()[0].click());
    expect(title()).toBe("Haferdrink");
    // A full read without the item (its receipts are gone); another item of the year is left, so the list and its search stay.
    a.bodies.mockImplementationOnce(async () => ({
      ...notes,
      receipts: [r("2026-03-06", "REWE", [L("KIWI", 100, { item: "Kiwi" })])],
    }));
    await act(() => listeners.forEach((f) => f()));
    await act(async () => {
      await new Promise((res) => setTimeout(res, 500));
    });
    expect(title()).toBe("Purchase history");
    expect(rows().map((b) => b.dataset.item)).toEqual(["kiwi"]);
    expect(document.activeElement).toBe(g.root.querySelector("[data-item-search]"));
  });

  it("tells two purchases of one store on one day apart by the time, and says offer and unit price to a screen reader", async () => {
    const day = (time: string, path: string): HistoryReceipt => ({
      ...r("2026-03-05", "REWE", [L("MILCH", 99, { item: "Milch", pack: "1 l", kind: "offer" })]),
      time,
      path,
    });
    await mount({}, { ...notes, receipts: [day("09:15", "K/2026/a.md"), day("17:40", "K/2026/b.md")] });
    await act(() => rows()[0].click());
    const buys = [...g.root.querySelectorAll<HTMLButtonElement>("button.rz-art-kauf")];
    expect(buys.map((b) => b.querySelector(".rz-vl-name")?.textContent)).toEqual([
      expect.stringContaining("17:40"),
      expect.stringContaining("09:15"),
    ]);
    // No aria-label that hides the rest: the text is read, with the action last.
    expect(buys[0].getAttribute("aria-label")).toBeNull();
    expect(buys[0].textContent).toMatch(/Offer[\s\S]*0[.,]99 per l[\s\S]*open note/);
  });
});
