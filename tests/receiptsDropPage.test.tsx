// @vitest-environment jsdom
// A receipt file dragged onto the import page (issue #495): the area, the read like a picked file, the message for more than one file. Invented data only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { PickedFile, ReceiptsApi } from "../src/ui/receiptsUi";
import { useGuide } from "./setupHarness";

const g = useGuide();

const api = (over: Partial<ReceiptsApi> = {}) =>
  ({
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(async () => ({ ok: false as const, message: "Read." })),
    aiInfo: () => ({ state: "none" as const, provider: "", model: "", unsure: false }),
    readWithAi: vi.fn(),
    readText: vi.fn(),
    duplicate: vi.fn(async () => undefined),
    save: vi.fn(),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    drop: { vaultFiles: () => [], pasteKey: "Ctrl+V" },
    ...over,
  }) as unknown as ReceiptsApi;

const mount = (a: ReceiptsApi) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
};
const target = () => g.root.querySelector(".rz-bon-import")!;
const fire = async (type: string, dt: unknown, el: Element = target(), keys: Record<string, boolean> = {}) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", { value: dt });
  Object.assign(e, keys);
  await act(async () => {
    el.dispatchEvent(e);
    await new Promise((r) => setTimeout(r, 0));
  });
  return e;
};
const fake = (name: string) => ({ name, size: 7, arrayBuffer: async () => new ArrayBuffer(7) });
const dt = (...files: ReturnType<typeof fake>[]) => ({ types: ["Files"], files, dropEffect: "none" });
const textDt = { types: ["text/plain"], files: [], dropEffect: "none" };
/** Obsidian's explorer starts a drag in this window. */
const explorerDrag = () => fire("dragstart", textDt, g.root.querySelector(".rz-bon-text button")!);
const vaultPdf: PickedFile = { name: "scan.pdf", size: 3, read: async () => new ArrayBuffer(3) };

describe("dropping a receipt file", () => {
  it("shows a permanent zone on a computer, lights it up while a file is over the page and dims it on leave", async () => {
    await mount(api());
    const zone = () => g.root.querySelector(".rz-bon-zone")!;
    expect(zone().textContent).toBe("Drag one or more PDFs or pictures here, or paste them with Ctrl+V");
    expect(zone().classList.contains("rz-bon-zone-an")).toBe(false);
    await fire("dragenter", dt(fake("bon.pdf")));
    expect(zone().classList.contains("rz-bon-zone-an")).toBe(true);
    expect(zone().textContent).toBe("Drop the receipt here");
    expect(g.root.querySelector(".rz-bon-ablage")).toBeNull();
    await fire("dragleave", dt());
    expect(zone().classList.contains("rz-bon-zone-an")).toBe(false);
  });
  it("shows no zone on a phone (no desktop hook)", async () => {
    await mount(api({ drop: undefined }));
    expect(g.root.querySelector(".rz-bon-zone")).toBeNull();
  });
  it("handles a file handed over from the purchase history like a drop, once", async () => {
    const a = api();
    const file = { name: "bon.pdf", size: 3, read: async () => new ArrayBuffer(3) };
    const take = vi.fn().mockReturnValueOnce([file]).mockReturnValue(undefined);
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined, takeDropped: take }), g.root));
    expect(a.readFile).toHaveBeenCalledWith(file);
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("keeps the zone lit while the drag moves onto a child and goes dark when it leaves the page", async () => {
    await mount(api());
    const child = g.root.querySelector(".rz-bon-text button")!;
    await fire("dragenter", dt(fake("bon.pdf")));
    await fire("dragleave", dt(), target(), { relatedTarget: child } as never);
    expect(g.root.querySelector(".rz-bon-zone-an")).not.toBeNull();
    await fire("dragleave", dt(), child, { relatedTarget: null } as never);
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
  });
  it("does not stay lit when a child is removed during the drag (no count to get stuck)", async () => {
    await mount(api());
    await fire("dragenter", dt(fake("bon.pdf")), g.root.querySelector(".rz-bon-text button")!);
    await act(() => {
      g.root.querySelector(".rz-bon-text button")!.remove();
    });
    await fire("dragleave", dt(), target(), { relatedTarget: null } as never);
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
  });
  it("goes dark when the drag ends elsewhere (a drop outside the page, Escape)", async () => {
    await mount(api());
    await fire("dragenter", dt(fake("bon.pdf")));
    await fire("drop", dt(fake("bon.pdf")), g.root.ownerDocument.body);
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
    await fire("dragenter", dt(fake("bon.pdf")));
    await fire("dragend", dt(), g.root.ownerDocument.body);
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
  });
  it("goes dark when the dragover stops without a leave or a drop (Escape)", async () => {
    await mount(api());
    await fire("dragenter", dt(fake("bon.pdf")));
    expect(g.root.querySelector(".rz-bon-zone-an")).not.toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
  });
  it("lets a vault file drag of the explorer go on to Obsidian, but keeps a file of the system to itself", async () => {
    const a = api({ drop: { vaultFiles: () => [vaultPdf], pasteKey: "Ctrl+V" } });
    await mount(a);
    const seen = vi.fn();
    g.root.ownerDocument.addEventListener("drop", seen);
    await explorerDrag();
    await fire("drop", textDt);
    expect(seen).toHaveBeenCalledTimes(1);
    await fire("drop", dt(fake("bon.pdf")));
    expect(seen).toHaveBeenCalledTimes(1);
    g.root.ownerDocument.removeEventListener("drop", seen);
  });
  it("reads the one dropped file like a picked one, and only after the drop", async () => {
    const a = api();
    await mount(a);
    await fire("dragenter", dt(fake("bon.pdf")));
    expect(a.readFile).not.toHaveBeenCalled();
    const e = await fire("drop", dt(fake("bon.pdf")));
    expect(e.defaultPrevented).toBe(true);
    expect(a.readFile).toHaveBeenCalledTimes(1);
    const picked = vi.mocked(a.readFile).mock.calls[0][0];
    expect([picked.name, picked.size]).toEqual(["bon.pdf", 7]);
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
    expect(g.root.textContent).toContain("Read.");
  });
  it("says so for a drop without a file and reads nothing", async () => {
    const a = api();
    await mount(a);
    await fire("drop", dt());
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("not a file");
  });
  it("says so when the read of the file throws (a folder, a file deleted since the drag), no error escapes", async () => {
    const a = api({ readFile: vi.fn(async () => Promise.reject(new Error("EISDIR"))) });
    await mount(a);
    await fire("drop", dt(fake("dir")));
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("not readable");
  });
  it("takes a vault file dragged from Obsidian's explorer, several start the run", async () => {
    const a = api({ drop: { vaultFiles: () => [vaultPdf], pasteKey: "Ctrl+V" } });
    await mount(a);
    await explorerDrag();
    await fire("drop", textDt);
    expect(a.readFile).toHaveBeenCalledWith(vaultPdf);
    const b = api({
      drop: { vaultFiles: () => [vaultPdf, vaultPdf], pasteKey: "Ctrl+V" },
      readFile: vi.fn(() => new Promise<never>(() => undefined)),
    });
    await mount(b);
    await explorerDrag();
    await fire("drop", textDt);
    expect(b.readFile).toHaveBeenCalledTimes(1);
    expect(g.root.textContent).toContain("Reading receipt 1 of 2");
  });
  it("does not believe a stale vault drag: text dropped on the paste row stays text", async () => {
    const a = api({ drop: { vaultFiles: () => [vaultPdf], pasteKey: "Ctrl+V" } });
    await mount(a);
    const e = await fire("drop", textDt, g.root.querySelector(".rz-bon-text button")!);
    expect(e.defaultPrevented).toBe(false);
    await explorerDrag();
    await fire("dragend", textDt, g.root.querySelector(".rz-bon-text button")!);
    const f = await fire("drop", textDt, g.root.querySelector(".rz-bon-text button")!);
    expect(f.defaultPrevented).toBe(false);
    expect(a.readFile).not.toHaveBeenCalled();
  });
  it("leaves a drag with Alt or Shift held to Obsidian", async () => {
    const a = api();
    await mount(a);
    const e = await fire("drop", dt(fake("bon.pdf")), target(), { altKey: true });
    expect(e.defaultPrevented).toBe(false);
    await fire("dragenter", dt(fake("bon.pdf")), target(), { shiftKey: true });
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
    expect(a.readFile).not.toHaveBeenCalled();
  });
  it("offers no area and takes no drop while a read is on its way", async () => {
    let done: (v: { ok: false; message: string }) => void = () => undefined;
    const a = api({ readFile: vi.fn(() => new Promise((r) => (done = r))) as never });
    await mount(a);
    await fire("drop", dt(fake("a.pdf")));
    const dragged = await fire("dragenter", dt(fake("b.pdf")));
    expect(dragged.defaultPrevented).toBe(false);
    expect(g.root.querySelector(".rz-bon-zone-an")).toBeNull();
    const e = await fire("drop", dt(fake("b.pdf")));
    expect(e.defaultPrevented).toBe(false);
    expect(a.readFile).toHaveBeenCalledTimes(1);
    await act(async () => done({ ok: false, message: "Read." }));
  });
  it("leaves other drags (text) alone and does nothing without the desktop hook", async () => {
    const a = api();
    await mount(a);
    const e = await fire("drop", textDt);
    expect(e.defaultPrevented).toBe(false);
    expect(a.readFile).not.toHaveBeenCalled();
    const b = api({ drop: undefined });
    await mount(b);
    const f = await fire("drop", dt(fake("bon.pdf")));
    expect(f.defaultPrevented).toBe(false);
    expect(b.readFile).not.toHaveBeenCalled();
  });
});
