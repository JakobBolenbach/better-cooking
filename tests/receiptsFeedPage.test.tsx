// @vitest-environment jsdom
// The box "Add regular prices to my price book" of the review (ADR 0014, part 6): on only where a stop of the chain is in use, off with the reason otherwise,
// the count of the lines that qualify, the line marks, what Save is told, and what the saved page says. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { ReceiptDraft } from "../src/receiptsService";
import { useGuide } from "./setupHarness";
import { PENNY_BON, REWE_BON } from "./receipts/fixtures";

const g = useGuide();

function api(
  stop: string | undefined,
  saved: Awaited<ReturnType<ReceiptsApi["save"]>> | undefined = undefined,
  priceBook = true,
) {
  const read = async (text: string) => {
    const r = readReceiptText(text);
    if (!r.ok) throw new Error(r.reason);
    const draft: ReceiptDraft = { receipt: r.receipt, source: "text", packHints: r.receipt.lines.map(() => "") };
    return { ok: true as const, draft };
  };
  return {
    keepOriginalPreset: false,
    priceBook,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(),
    aiInfo: vi.fn(() => ({ state: "none" as const, provider: "", model: "", unsure: false })),
    readWithAi: vi.fn(),
    readText: vi.fn(read),
    duplicate: vi.fn(async () => undefined),
    priceBookStop: vi.fn(async () => stop),
    openNote: vi.fn(),
    save: vi.fn<ReceiptsApi["save"]>(
      async () =>
        saved ?? {
          ok: true as const,
          chain: "REWE",
          date: "2026-12-04",
          totalCents: 935,
          path: "Receipts/2026/x.md",
          folder: "Receipts",
        },
    ),
  } satisfies ReceiptsApi;
}

const tap = (el: Element | null | undefined) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const byLabel = (label: string) =>
  [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
const box = () =>
  [...g.root.querySelectorAll<HTMLLabelElement>("label.rz-haken-zeile")]
    .find((l) => l.textContent?.includes("price book"))
    ?.querySelector("input") as HTMLInputElement;
const area = async () => {
  if (!g.root.querySelector("textarea"))
    await act(async () => {
      (g.root.querySelector(".rz-bon-text button") as HTMLElement).click();
    });
  return g.root.querySelector("textarea")!;
};
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

async function review(a: ReceiptsApi, text = REWE_BON) {
  g.root.classList.add("rz-app");
  await act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
  await type(await area(), text);
  await tap(byLabel("Read text"));
  await flush();
}

describe("the price book box in the review", () => {
  it("is not there with the price comparison off (ADR 0020): no box, no question, Save asks for no feed", async () => {
    const a = api("REWE Süd", undefined, false);
    await review(a);
    expect(box()).toBeFalsy();
    expect(a.priceBookStop).not.toHaveBeenCalled();
    expect(g.root.textContent).not.toContain("price book");
    await tap(byLabel("Save"));
    expect(a.save.mock.calls[0][3]).toBe(false);
  });
  it("is on when a stop of the chain is in use, names how many lines qualify (none yet), and Save asks for the feed", async () => {
    const a = api("REWE Süd");
    await review(a);
    expect(a.priceBookStop).toHaveBeenCalledWith("REWE");
    expect(box().checked).toBe(true);
    expect(box().disabled).toBe(false);
    expect(g.root.textContent).toContain("No line is confirmed as regular price with a pack size yet");
    await tap(byLabel("Save"));
    expect(a.save.mock.calls[0][3]).toBe(true);
  });
  it("counts the lines once they are confirmed with a pack size, and marks them", async () => {
    await review(api("REWE Süd"));
    await tap(g.root.querySelector('input[aria-label="Mark BANANEN"]'));
    await tap(byLabel("Confirm marked lines as regular price"));
    expect(g.root.textContent).toContain("No line is confirmed as regular price with a pack size yet");
    const item = g.root.querySelector('input[aria-label="Mark BANANEN"]')!.closest("li")!;
    await type(item.querySelectorAll<HTMLInputElement>('input[type="text"]')[4], "Banane");
    expect(g.root.textContent).toContain("Lines for the price book: 1, at the store REWE Süd.");
    expect(item.textContent).toContain("Goes into the price book.");
  });
  it("is off and disabled with the reason when no stop of the chain is in use, and Save asks for no feed", async () => {
    const a = api(undefined);
    await review(a, PENNY_BON);
    expect(box().checked).toBe(false);
    expect(box().disabled).toBe(true);
    expect(g.root.textContent).toContain("no stop of Penny is in use");
    await tap(byLabel("Save"));
    expect(a.save.mock.calls[0][3]).toBe(false);
  });
  it("can be switched off by the user, and then Save asks for no feed", async () => {
    const a = api("REWE Süd");
    await review(a);
    await tap(box());
    expect(box().checked).toBe(false);
    await tap(byLabel("Save"));
    expect(a.save.mock.calls[0][3]).toBe(false);
  });
  it("asks again when the chain is corrected", async () => {
    const a = api("REWE Süd");
    await review(a);
    const chain = [...g.root.querySelectorAll<HTMLLabelElement>("label.rz-bon-zelle")]
      .find((l) => l.querySelector(".rz-feld-name")?.textContent === "Store")
      ?.querySelector("input") as HTMLInputElement;
    await type(chain, "Penny");
    await flush();
    expect(a.priceBookStop).toHaveBeenLastCalledWith("Penny");
  });
});

describe("the saved page says what the feed did", () => {
  const saved = (fed: object) => ({
    ok: true as const,
    chain: "REWE",
    date: "2026-12-04",
    totalCents: 935,
    path: "Receipts/2026/x.md",
    folder: "Receipts",
    fed,
  });
  it("names the counts", async () => {
    await review(api("REWE Süd", saved({ added: 2, updated: 1, removed: 1, skipped: 3 }) as never));
    await tap(byLabel("Save"));
    expect(g.root.textContent).toContain(
      "Price book: 2 added, 1 updated, 1 removed, 3 left out because a newer price is there.",
    );
  });
  it("names only what happened, and says when nothing changed", async () => {
    await review(api("REWE Süd", saved({ added: 0, updated: 0, removed: 0, skipped: 0 }) as never));
    await tap(byLabel("Save"));
    expect(g.root.textContent).toContain("Price book: nothing changed.");
  });
  it("says so when the receipt is saved and the price book is not", async () => {
    await review(api("REWE Süd", saved({ error: "Disk full." }) as never));
    await tap(byLabel("Save"));
    expect(g.root.textContent).toContain("Receipt saved");
    expect(g.root.textContent).toContain("the price book could not be updated: Disk full.");
  });
  it("says nothing about the price book when the box was off", async () => {
    await review(api("REWE Süd"));
    await tap(box());
    await tap(byLabel("Save"));
    expect(g.root.textContent).not.toContain("Price book:");
  });
});
