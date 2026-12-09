// @vitest-environment jsdom
// The page "Purchase history" (ADR 0014 "History view"): month, store and category of the chosen year, the deposit on its own, the year switch, the
// empty state, what was left out, a refresh after a change. Invented receipts only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptHistoryPage } from "../src/ui/receiptHistoryPage";
import type { PickedFile, ReceiptsApi } from "../src/ui/receiptsUi";
import type { ReceiptHistoryApi } from "../src/ui/receiptHistoryUi";
import type { ReceiptLine } from "../src/receipts/types";
import type { HistoryNotes, HistoryReceipt } from "../src/receiptHistory";
import { useGuide } from "./setupHarness";

const g = useGuide();

const r = (date: string, totalCents: number, chain = "REWE", over: Partial<HistoryReceipt> = {}): HistoryReceipt => ({
  path: `K/${date.slice(0, 4)}/${date} ${chain}.md`,
  chain,
  date,
  totalCents,
  depositCents: 0,
  lines: [{ name: "Apfel", totalCents, pack: "", item: "Apfel", kind: "" }],
  ...over,
});
const notes = (receipts: HistoryReceipt[], over: Partial<HistoryNotes> = {}): HistoryNotes => ({
  receipts,
  unreadable: [],
  foreign: [],
  twice: [],
  possibleDoubles: [],
  ...over,
});

function api(n: HistoryNotes) {
  const listeners: (() => void)[] = [];
  const a = {
    heads: vi.fn(async (progress?: (a: number, b: number) => void, _live?: () => boolean) => (progress?.(1, 1), n)),
    bodies: vi.fn(async (progress: (a: number, b: number) => void, _live?: () => boolean) => (progress(1, 1), n)),
    onChange: vi.fn((f: () => void) => (listeners.push(f), () => undefined)),
    openNote: vi.fn(),
  } satisfies ReceiptHistoryApi;
  return { a, change: () => listeners.forEach((f) => f()) };
}

const mount = async (
  a: ReceiptHistoryApi,
  extra: { onImport?: (f?: PickedFile) => void; drop?: ReceiptsApi["drop"] } = {},
) => {
  g.root.classList.add("rz-app");
  await act(() => render(h(ReceiptHistoryPage, { api: a, onBack: () => undefined, ...extra }), g.root));
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
};

describe("the page Purchase history", () => {
  it("shows the latest year with its total, month, store and category", async () => {
    const { a } = api(notes([r("2026-03-05", 1000), r("2026-04-01", 500, "Penny"), r("2025-01-01", 9999)]));
    await mount(a);
    const text = g.root.textContent ?? "";
    expect(text).toContain("2026");
    expect(g.root.querySelectorAll(".rz-vl-gruppe")).toHaveLength(4);
    expect(g.root.querySelector(".rz-vl-summe strong")?.textContent).toMatch(/15[.,]00/);
    expect(g.root.querySelector(".rz-vl-pfand")).toBeTruthy();
    expect(text).not.toMatch(/99[.,]99/);
  });

  it("switches the year back and forward, off at the ends of the years with receipts", async () => {
    const { a } = api(notes([r("2026-03-05", 1000), r("2024-01-01", 9999)]));
    await mount(a);
    expect(g.root.querySelector("select")).toBeNull();
    const prev = g.root.querySelector<HTMLButtonElement>('button[aria-label="Previous year"]')!;
    const next = g.root.querySelector<HTMLButtonElement>('button[aria-label="Next year"]')!;
    expect(g.root.querySelector(".rz-vl-jahr-zahl")?.textContent).toBe("2026");
    expect(next.disabled).toBe(true);
    expect(prev.disabled).toBe(false);
    await act(() => prev.click());
    // 2025 has no receipt and is skipped.
    expect(g.root.querySelector(".rz-vl-jahr-zahl")?.textContent).toBe("2024");
    expect(g.root.querySelector(".rz-vl-summe strong")?.textContent).toMatch(/99[.,]99/);
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    await act(() => next.click());
    expect(g.root.querySelector(".rz-vl-jahr-zahl")?.textContent).toBe("2026");
  });

  it("colours only the running month in the accent", async () => {
    const now = new Date();
    const y = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const { a } = api(notes([r(`${y}-01-02`, 1000), r(`${y}-${mm}-02`, 500), r(`${y - 1}-${mm}-02`, 700)]));
    await mount(a);
    const hot = g.root.querySelectorAll(".rz-vl-jetzt");
    expect(hot).toHaveLength(1);
    expect(hot[0].textContent).toContain(new Intl.DateTimeFormat("en", { month: "long" }).format(now));
    expect(g.root.querySelectorAll(".rz-vl-gruppe")[0].contains(hot[0])).toBe(true);
    // An earlier year has no running month.
    await act(() => g.root.querySelector<HTMLButtonElement>('button[aria-label="Previous year"]')!.click());
    expect(g.root.querySelector(".rz-vl-jetzt")).toBeNull();
  });

  it("uses the shared heading and has no own heading style or technical sentence", async () => {
    const { a } = api(notes([r("2026-03-05", 1000)]));
    await mount(a);
    expect(g.root.querySelectorAll("h2.rz-h2").length).toBeGreaterThanOrEqual(4);
    expect(g.root.querySelector(".rz-vl-titel")).toBeNull();
    expect(g.root.textContent).not.toMatch(/only reads|saves nothing|sends nothing/i);
    expect(g.root.querySelector(".rz-vl-fuss")).toBeTruthy();
  });

  it("shows the deposit on its own, out of the categories", async () => {
    const { a } = api(
      notes([
        r("2026-03-05", 1025, "REWE", {
          depositCents: 25,
          lines: [
            { name: "Apfel", totalCents: 1000, pack: "", item: "Apfel", kind: "" },
            { name: "PFAND", depositCents: 25, pack: "", item: "", kind: "" },
          ],
        }),
      ]),
    );
    await mount(a);
    expect(g.root.querySelector(".rz-vl-pfand")?.textContent).toMatch(/0[.,]25/);
    const cat = [...g.root.querySelectorAll(".rz-vl-gruppe")][2];
    expect(cat.textContent).toMatch(/10[.,]00/);
    expect(cat.textContent).not.toMatch(/10[.,]25/);
  });

  it("says there is nothing yet and offers the import", async () => {
    const onImport = vi.fn();
    await mount(api(notes([])).a, { onImport });
    expect(g.root.querySelector(".rz-leer .rz-leer-icon")).toBeTruthy();
    expect(g.root.querySelector(".rz-leer-titel")?.textContent).toBe("No receipts yet");
    expect(g.root.querySelector(".rz-vl-gruppe")).toBeNull();
    // One primary only, the one under the intro.
    expect(g.root.querySelectorAll(".rz-knopf-haupt")).toHaveLength(1);
    (g.root.querySelector(".rz-knopf-haupt") as HTMLButtonElement).click();
    expect(onImport).toHaveBeenCalled();
  });

  it("names what was left out and opens a note", async () => {
    const { a } = api(
      notes([r("2026-03-05", 1000)], {
        unreadable: ["K/2026/u1.md", "K/2026/u2.md"],
        foreign: ["K/2026/f.md"],
        twice: ["Privat/Kassenbons/2026/x.md"],
      }),
    );
    await mount(a);
    expect(g.root.textContent).toContain("2");
    expect(g.root.querySelectorAll(".rz-hinweis-warn")).toHaveLength(2);
    const open = [...g.root.querySelectorAll<HTMLButtonElement>(".rz-vl-pfad")];
    open.find((b) => b.textContent === "Privat/Kassenbons/2026/x.md")?.click();
    expect(a.openNote).toHaveBeenCalledWith("Privat/Kassenbons/2026/x.md");
    expect(g.root.textContent).toContain("K/2026/u1.md");
    expect(g.root.textContent).toContain("K/2026/f.md");
  });

  it("lists at most six paths of copies, then says how many more", async () => {
    const twice = Array.from({ length: 9 }, (_, i) => `Privat/Kassenbons/2026/c${i}.md`);
    const { a } = api(notes([r("2026-03-05", 1000)], { twice }));
    await mount(a);
    expect(g.root.querySelectorAll(".rz-vl-pfad")).toHaveLength(6);
    expect(g.root.textContent).toContain("3 more");
  });

  it("says '1 more' in the singular when exactly seven paths are listed", async () => {
    const twice = Array.from({ length: 7 }, (_, i) => `Privat/Kassenbons/2026/c${i}.md`);
    const { a } = api(notes([r("2026-03-05", 1000)], { twice }));
    await mount(a);
    expect(g.root.querySelectorAll(".rz-vl-pfad")).toHaveLength(6);
    expect(g.root.textContent).toContain("1 more note");
    expect(g.root.textContent).not.toContain("1 more notes");
  });

  it("shows each group of possible doubles on its own row and caps by whole groups", async () => {
    const possibleDoubles = Array.from({ length: 5 }, (_, i) => [`K/2026/a${i}.md`, `K/2026/b${i}.md`]);
    const { a } = api(notes([r("2026-03-05", 1000)], { possibleDoubles }));
    await mount(a);
    const rows = [...g.root.querySelectorAll(".rz-vl-gruppe-doppelt")];
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.querySelectorAll(".rz-vl-pfad")).toHaveLength(2);
    expect(g.root.textContent).toContain("2 more groups");
  });

  it("says '1 more group' in the singular", async () => {
    const possibleDoubles = Array.from({ length: 4 }, (_, i) => [`K/2026/a${i}.md`, `K/2026/b${i}.md`]);
    const { a } = api(notes([r("2026-03-05", 1000)], { possibleDoubles }));
    await mount(a);
    expect(g.root.textContent).toContain("1 more group");
    expect(g.root.textContent).not.toContain("1 more groups");
  });

  it("draws a negative amount without a bar, marked as a minus", async () => {
    const lines: ReceiptLine[] = [{ name: "Rabatt", totalCents: -500, pack: "", item: "", kind: "" }];
    const { a } = api(notes([r("2026-03-05", -500, "REWE", { lines })]));
    await mount(a);
    const rows = [...g.root.querySelectorAll(".rz-vl-zeile")];
    const minus = rows.filter((x) => x.classList.contains("rz-vl-minus"));
    expect(minus.length).toBeGreaterThan(0);
    for (const m of minus) expect(m.querySelector<HTMLElement>(".rz-vl-balken span")?.style.width).toBe("0%");
  });

  it("passes a check to every pass and tells a pass it is not wanted after a newer one and after unmount", async () => {
    const lives: (() => boolean)[] = [];
    const { a, change } = api(notes([r("2026-03-05", 1000)]));
    a.heads.mockImplementation(async (_p, live) => (live && lives.push(live), notes([])));
    vi.useFakeTimers();
    try {
      await mount(a);
      change();
      await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
      expect(lives.length).toBe(2);
      expect(lives[0]()).toBe(false);
      expect(lives[1]()).toBe(true);
      await act(() => render(null, g.root));
      expect(lives[1]()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads again after a note changed", async () => {
    const { a, change } = api(notes([r("2026-03-05", 1000)]));
    vi.useFakeTimers();
    try {
      await mount(a);
      const before = a.heads.mock.calls.length;
      change();
      await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
      expect(a.heads.mock.calls.length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not read again when the view renders with a new API object", async () => {
    const { a } = api(notes([r("2026-03-05", 1000)]));
    await mount(a);
    const before = a.heads.mock.calls.length;
    for (let i = 0; i < 3; i++) await mount({ ...a });
    expect(a.heads.mock.calls.length).toBe(before);
  });

  it("says how far the reading of the fields is before anything can be shown", async () => {
    const { a } = api(notes([r("2026-03-05", 1000)]));
    a.heads.mockImplementation(async (progress) => {
      progress?.(12, 30);
      return new Promise(() => undefined);
    });
    await mount(a);
    expect(g.root.querySelector("[role=status]")?.textContent).toMatch(/12.*30/);
    expect(g.root.querySelector(".rz-vl-gruppe")).toBeNull();
  });

  describe("a receipt file dropped on the page (desktop)", () => {
    const fake = (name: string) => ({ name, size: 7, arrayBuffer: async () => new ArrayBuffer(7) });
    const fire = async (type: string, files: ReturnType<typeof fake>[]) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, "dataTransfer", { value: { types: ["Files"], files, dropEffect: "none" } });
      await act(async () => {
        g.root.querySelector(".rz-bon-ziel")!.dispatchEvent(e);
        await new Promise((res) => setTimeout(res, 0));
      });
      return e;
    };
    const page = () => api(notes([r("2026-03-05", 1000)])).a;
    it("shows the overlay while a file is over, and hands the one file to the import on the drop", async () => {
      const onImport = vi.fn();
      await mount(page(), { onImport, drop: { vaultFiles: () => [] } });
      expect(g.root.querySelector(".rz-bon-ablage")).toBeNull();
      await fire("dragenter", [fake("bon.pdf")]);
      expect(g.root.querySelector(".rz-bon-ablage")?.textContent).toBe("Drop the receipt here");
      const e = await fire("drop", [fake("bon.pdf")]);
      expect(e.defaultPrevented).toBe(true);
      expect(g.root.querySelector(".rz-bon-ablage")).toBeNull();
      expect(onImport).toHaveBeenCalledTimes(1);
      expect((onImport.mock.calls[0] as [PickedFile])[0].name).toBe("bon.pdf");
    });
    it("says so for more than one file and opens nothing", async () => {
      const onImport = vi.fn();
      await mount(page(), { onImport, drop: { vaultFiles: () => [] } });
      await fire("drop", [fake("a.pdf"), fake("b.pdf")]);
      expect(onImport).not.toHaveBeenCalled();
      expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("one receipt at a time");
    });
    it("clears the message of a refused drop with the next drag", async () => {
      await mount(page(), { onImport: vi.fn(), drop: { vaultFiles: () => [] } });
      await fire("drop", [fake("a.pdf"), fake("b.pdf")]);
      expect(g.root.querySelector('[role="alert"] svg')).not.toBeNull();
      await fire("dragenter", [fake("c.pdf")]);
      expect(g.root.querySelector('[role="alert"]')).toBeNull();
    });
    it("takes no drop on a phone", async () => {
      const onImport = vi.fn();
      await mount(page(), { onImport });
      const e = await fire("drop", [fake("bon.pdf")]);
      expect(e.defaultPrevented).toBe(false);
      expect(onImport).not.toHaveBeenCalled();
    });
  });
});
