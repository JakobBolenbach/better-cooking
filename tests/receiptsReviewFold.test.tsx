// @vitest-environment jsdom
// The review with reading rows and a one-line head that open their fields (issue #514). Invented receipt only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptReview } from "../src/ui/receiptReview";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import type { ReviewLeave } from "../src/ui/useReviewLeave";
import type { ReceiptDraft } from "../src/receiptsService";
import type { Receipt } from "../src/receipts/types";
import { useGuide } from "./setupHarness";

const g = useGuide();

const line = (name: string, over: Partial<Receipt["lines"][number]> = {}) => ({
  name,
  qty: 4,
  unitCents: 79,
  totalCents: 316,
  pack: "",
  item: "",
  kind: "" as const,
  ...over,
});
const receipt = (over: Partial<Receipt> = {}): Receipt => ({
  chain: "REWE",
  date: "2026-12-04",
  time: "12:34",
  totalCents: 516,
  lines: [line("MILCH"), line("KIWI GOLD", { qty: 1, unitCents: 200, totalCents: 200 })],
  payment: [],
  parser: "rewe@1",
  vatTable: [],
  ...over,
});

const leave = (): ReviewLeave => ({
  asking: false,
  edit: vi.fn(),
  busy: vi.fn(),
  discard: vi.fn(),
  keep: vi.fn(),
  confirm: vi.fn(),
});

async function mount(r: Receipt, over: Partial<ReceiptsApi> = {}) {
  const save = vi.fn(async () => ({
    ok: true as const,
    chain: "REWE",
    date: "2026-12-04",
    totalCents: 516,
    path: "x.md",
    folder: "f",
  }));
  const api = {
    keepOriginalPreset: false,
    duplicate: vi.fn(async () => undefined),
    priceBookStop: vi.fn(async () => undefined),
    save,
    ...over,
  } as unknown as ReceiptsApi;
  const draft: ReceiptDraft = { receipt: r, source: "text", packHints: r.lines.map(() => "") };
  const lv = leave();
  const onSaved = vi.fn();
  g.root.classList.add("rz-app");
  await act(() => render(h(ReceiptReview, { draft, api, onSaved, leave: lv, onReplace: () => undefined }), g.root));
  return { save, lv, onSaved };
}
const rows = () => [...g.root.querySelectorAll<HTMLButtonElement>("button.rz-bon-lesen")];
const tap = (el: Element | null | undefined) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const headButton = () => g.root.querySelector<HTMLButtonElement>(".rz-bon-kopfzeile-zeile button")!;

describe("reading rows", () => {
  it("shows name, quantity times unit price and the total, closed", async () => {
    await mount(receipt());
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain("MILCH");
    expect(rows()[0].textContent).toContain("4 × 0.79");
    expect(rows()[0].textContent).toContain("3.16");
    expect(rows().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    expect(g.root.querySelector(`#${rows()[0].getAttribute("aria-controls")}`)).not.toBeNull();
  });

  it("toggles by tap, moves the focus into the first field and back to the row", async () => {
    await mount(receipt());
    g.root.ownerDocument.body.append(g.root);
    await tap(rows()[0]);
    expect(rows()[0].getAttribute("aria-expanded")).toBe("true");
    const body = g.root.querySelector(`#${rows()[0].getAttribute("aria-controls")}`)!;
    expect(body.classList.contains("offen")).toBe(true);
    expect(g.root.ownerDocument.activeElement).toBe(body.querySelector("input"));
    await tap(rows()[0]);
    expect(rows()[0].getAttribute("aria-expanded")).toBe("false");
    expect(g.root.ownerDocument.activeElement).toBe(rows()[0]);
  });

  it("starts a line with a problem open and marked, and the others closed", async () => {
    await mount(receipt({ lines: [line("MILCH", { totalCents: 999 }), line("KIWI", { name: "" }), line("OK")] }));
    expect(rows().map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "true", "false"]);
    const li = g.root.querySelectorAll("li.rz-bon-zeile");
    expect([...li].map((l) => l.classList.contains("falsch"))).toEqual([true, true, false]);
    expect(li[0].textContent).toContain("Check this line");
  });

  it("keeps editing a field of an open row working: row, band and receiptChanged follow", async () => {
    const { lv } = await mount(receipt());
    await tap(rows()[0]);
    const field = g.root.querySelectorAll<HTMLInputElement>("li.rz-bon-zeile")[0].querySelectorAll("input")[3];
    await type(field, "3,00");
    expect(rows()[0].textContent).toContain("3.00");
    expect(g.root.querySelector(".rz-bon-band")?.textContent).toContain("differ from the total");
    const last = (lv.edit as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as Receipt;
    expect(last.lines[0].totalCents).toBe(300);
  });

  it("saves with every row closed", async () => {
    const { save, onSaved } = await mount(receipt());
    expect(rows().every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true);
    await tap(g.root.querySelector(".rz-knopf-haupt"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalled();
  });

  it("keeps the price book cells in the open form only when the comparison is on", async () => {
    await mount(receipt(), { priceBook: true });
    expect(g.root.querySelectorAll("li.rz-bon-zeile select")).toHaveLength(2);
    expect(g.root.querySelectorAll("li.rz-bon-zeile .rz-bon-haken")).toHaveLength(2);
    await act(() => render(null, g.root));
    await mount(receipt());
    expect(g.root.querySelectorAll("li.rz-bon-zeile select")).toHaveLength(0);
  });
});

describe("the head", () => {
  it("is one line and closed when store and date are there", async () => {
    await mount(receipt());
    const text = g.root.querySelector(".rz-bon-kopfzeile-text")!.textContent;
    expect(text).toBe("REWE · 4 Dec 2026 · 12:34 · €5.16");
    expect(headButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens its four fields on the button and changes the line", async () => {
    await mount(receipt());
    await tap(headButton());
    expect(headButton().getAttribute("aria-expanded")).toBe("true");
    const first = g.root.querySelector<HTMLInputElement>(".rz-bon-kopfzeile .rz-bon-auf input")!;
    await type(first, "Edeka");
    expect(g.root.querySelector(".rz-bon-kopfzeile-text")!.textContent).toContain("EDEKA");
  });

  it("starts open when the date is missing", async () => {
    await mount(receipt({ date: "" }));
    expect(headButton().getAttribute("aria-expanded")).toBe("true");
    expect(g.root.querySelector(".rz-bon-kopfzeile-text")!.textContent).toContain("Date missing");
  });
});
