// The kit of the tests of the run of the receipts page that belongs to the open view (issue #601): invented bons, a host, and the page shown and left again.
import { vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptSession } from "../src/receiptSession";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { ReadOutcome, ReceiptDraft } from "../src/receiptsService";
import { useGuide } from "./setupHarness";
import { REWE_BON } from "./receipts/fixtures";

export const g = useGuide();

export const draft = (name?: string): ReceiptDraft => {
  const r = readReceiptText(REWE_BON);
  if (!r.ok) throw new Error(r.reason);
  return {
    receipt: r.receipt,
    source: "ai-photo",
    packHints: r.receipt.lines.map(() => ""),
    ...(name ? { original: { name, data: new ArrayBuffer(4), kind: "png" as const } } : {}),
  };
};
export const picture = (name: string): ReadOutcome => ({
  ok: false,
  message: "A picture.",
  aiSource: { name, data: new ArrayBuffer(4), kind: "image", fileKind: "png" },
  quiet: true,
});
export const later = <T,>() => {
  let done!: (v: T) => void;
  const promise = new Promise<T>((r) => (done = r));
  return { promise, done };
};
export function api(over: Partial<ReceiptsApi> = {}) {
  return {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(async (f: { name: string }) => picture(f.name)),
    aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false })),
    readWithAi: vi.fn<ReceiptsApi["readWithAi"]>(async (s) => ({ ok: true, draft: draft(s.name) })),
    readText: vi.fn(),
    duplicate: vi.fn(async () => undefined),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    save: vi.fn(),
    ...over,
  };
}
export const file = (name: string) => ({ name, size: 3, read: async () => new ArrayBuffer(3) });
export const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
export const btn = (label: string) =>
  [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
export const tap = async (label: string) => {
  const b = btn(label);
  if (!b) throw new Error(`no button "${label}" in: ${g.root.textContent}`);
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  await flush();
};
export const head = () => g.root.querySelector(".rz-bon-folge")?.textContent ?? "";
/** The page shown, and left again (the sub page of another page replaces it). */
export const show = (
  s: ReceiptSession,
  a: ReceiptsApi,
  names?: string[],
  takeDropped?: () => ReturnType<typeof file>[] | undefined,
) =>
  act(() =>
    render(
      h(ReceiptsPage, { api: a, session: s, onBack: () => undefined, startFiles: names?.map(file), takeDropped }),
      g.root,
    ),
  );
export const leave = () => act(() => render(h("p", {}, "recipes"), g.root));
