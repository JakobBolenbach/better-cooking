// @vitest-environment jsdom
// A picture pasted onto the import page (issue #504): taken like a picked file, the offer of the own AI before any request, text left alone, the messages of the
// drop, and the button "Paste picture" of a phone. Invented data only.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { useGuide } from "./setupHarness";

const g = useGuide();
const picture = { name: "image.png", data: new ArrayBuffer(4), kind: "image" as const, fileKind: "png" as const };

const api = (over: Partial<ReceiptsApi> = {}) =>
  ({
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(async () => ({ ok: false as const, message: "This is a picture.", aiSource: picture })),
    aiInfo: () => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false }),
    readWithAi: vi.fn(),
    readText: vi.fn(),
    duplicate: vi.fn(async () => undefined),
    save: vi.fn(),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    drop: { vaultFiles: () => [] },
    ...over,
  }) as unknown as ReceiptsApi;

const mount = (a: ReceiptsApi) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
};
const fake = (name: string) => ({ name, size: 4, type: "image/png", arrayBuffer: async () => new ArrayBuffer(4) });
/** A synthetic paste event with a clipboard, fired at `el` (bubbling to the document, as a real one). */
const paste = async (el: Element, data: { files?: unknown[]; types?: string[] }) => {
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

afterEach(() => vi.unstubAllGlobals());

describe("pasting a picture onto the import step", () => {
  it("takes it like a picked file and offers the own AI, sending nothing before the click", async () => {
    const a = api();
    await mount(a);
    const e = await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("image.png")], types: ["Files"] });
    expect(e.defaultPrevented).toBe(true);
    expect(a.readFile).toHaveBeenCalledTimes(1);
    expect((a.readFile as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ name: "image.png", size: 4 });
    expect(g.root.textContent).toContain("Google Gemini");
    expect(a.readWithAi).not.toHaveBeenCalled();
  });
  it("works from the page body too (nothing focused), but not from an editor of another tab", async () => {
    const a = api();
    await mount(a);
    await paste(document.body, { files: [fake("image.png")], types: ["Files"] });
    expect(a.readFile).toHaveBeenCalledTimes(1);
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    document.body.append(editor);
    const e = await paste(editor, { files: [fake("image.png")], types: ["Files"] });
    editor.remove();
    expect(e.defaultPrevented).toBe(false);
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("leaves pasted text alone, in the text field and elsewhere", async () => {
    const a = api();
    await mount(a);
    await act(async () => {
      (g.root.querySelector(".rz-bon-text button") as HTMLElement).click();
    });
    const field = g.root.querySelector("textarea")!;
    const text = await paste(field, { types: ["text/plain"] });
    expect(text.defaultPrevented).toBe(false);
    const both = await paste(field, { files: [fake("image.png")], types: ["text/plain", "Files"] });
    expect(both.defaultPrevented).toBe(false);
    expect(a.readFile).not.toHaveBeenCalled();
  });
  it("gives the message of the drop for more than one picture and reads none", async () => {
    const a = api();
    await mount(a);
    await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("a.png"), fake("b.png")], types: ["Files"] });
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("one receipt at a time");
  });
  it("hands a file that is no picture to the one reader, which refuses it as for a pick", async () => {
    const a = api({ readFile: vi.fn(async () => ({ ok: false as const, message: "Neither a PDF nor a picture." })) });
    await mount(a);
    await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("x.zip")], types: ["Files"] });
    expect(a.readFile).toHaveBeenCalledTimes(1);
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("Neither a PDF");
  });
});

describe("the button Paste picture", () => {
  const blob = { size: 4, arrayBuffer: async () => new ArrayBuffer(4) };
  const tap = async () => {
    await act(async () => {
      byLabel("Paste picture")!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
  };
  it("is not there on a computer", async () => {
    await mount(api());
    expect(byLabel("Paste picture")).toBeUndefined();
  });
  it("is there on a phone (no drop), and reads the clipboard on the tap only", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { read: async () => [{ types: ["image/png"], getType: async () => blob }] },
    });
    const a = api({ drop: undefined });
    await mount(a);
    expect(a.readFile).not.toHaveBeenCalled();
    await tap();
    expect(a.readFile).toHaveBeenCalledTimes(1);
    expect(g.root.textContent).toContain("Google Gemini");
  });
  it("says what to do where the platform does not let the page read the clipboard", async () => {
    vi.stubGlobal("navigator", {});
    const a = api({ drop: undefined });
    await mount(a);
    await tap();
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain(
      "does not let Better Cooking read the clipboard",
    );
  });
});
