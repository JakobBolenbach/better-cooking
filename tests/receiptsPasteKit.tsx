// Shared by the tests of the paste on the import step of the receipts (#504, #537, #548): the page's api, mounting, a synthetic paste event, the window's navigator.
import { afterEach, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { forgetRefusal } from "../src/ui/receiptPasteArea";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { useGuide } from "./setupHarness";

const picture = { name: "image.png", data: new ArrayBuffer(4), kind: "image" as const, fileKind: "png" as const };

export const api = (over: Partial<ReceiptsApi> = {}) =>
  ({
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(async () => ({
      ok: false as const,
      message: "This is a picture.",
      aiSource: picture,
      quiet: true,
    })),
    aiInfo: () => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false }),
    readWithAi: vi.fn(),
    readText: vi.fn(),
    duplicate: vi.fn(async () => undefined),
    save: vi.fn(),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    drop: { vaultFiles: () => [], pasteKey: "Ctrl+V" },
    ...over,
  }) as unknown as ReceiptsApi;

export const fake = (name: string) => ({
  name,
  size: 4,
  type: "image/png",
  arrayBuffer: async () => new ArrayBuffer(4),
});

/** The window's own navigator is the one the page reads (it may live in a popout window). */
export const setNavigator = (over: Record<string, unknown>) => {
  const nav = document.defaultView!.navigator;
  for (const [k, v] of Object.entries(over)) Object.defineProperty(nav, k, { value: v, configurable: true });
};

/** The harness of the page for a test file: the root, mounting, a synthetic paste event fired at an element, the button by its label. Cleans up after each test. */
export function usePasteKit() {
  const g = useGuide();
  const mount = (a: ReceiptsApi) => {
    g.root.classList.add("rz-app");
    return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
  };
  /** A synthetic paste event with a clipboard, fired at `el` (bubbling to the document, as a real one). */
  const paste = async (el: Element, data: { files?: unknown[]; types?: string[]; getData?: () => string }) => {
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { files: [], types: [], ...data } });
    await act(async () => {
      el.dispatchEvent(e);
      await new Promise((r) => setTimeout(r, 0));
    });
    return e;
  };
  const byLabel = (label: string) =>
    [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
  afterEach(() => {
    const nav = document.defaultView!.navigator as unknown as Record<string, unknown>;
    for (const k of ["clipboard", "permissions"]) delete nav[k];
    forgetRefusal();
    document.querySelectorAll(".workspace-leaf, .modal-container, .rz-fenster-grund").forEach((e) => e.remove());
  });
  return { g, mount, paste, byLabel };
}
