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
    drop: { vaultFile: () => undefined },
    ...over,
  }) as unknown as ReceiptsApi;

const mount = (a: ReceiptsApi) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
};
const target = () => g.root.querySelector(".rz-bon-import")!;
const fire = async (type: string, dt: unknown) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", { value: dt });
  await act(async () => {
    target().dispatchEvent(e);
    await new Promise((r) => setTimeout(r, 0));
  });
  return e;
};
const fake = (name: string) => ({ name, size: 7, arrayBuffer: async () => new ArrayBuffer(7) });
const dt = (...files: ReturnType<typeof fake>[]) => ({ types: ["Files"], files, dropEffect: "none" });

describe("dropping a receipt file", () => {
  it("shows the area while a file is over the page and hides it on leave", async () => {
    await mount(api());
    expect(g.root.querySelector(".rz-bon-ablage")).toBeNull();
    await fire("dragenter", dt(fake("bon.pdf")));
    expect(g.root.querySelector(".rz-bon-ablage")?.textContent).toBe("Drop the receipt here");
    expect(target().classList.contains("rz-bon-ueber")).toBe(true);
    await fire("dragleave", dt());
    expect(g.root.querySelector(".rz-bon-ablage")).toBeNull();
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
    expect(g.root.querySelector(".rz-bon-ablage")).toBeNull();
    expect(g.root.textContent).toContain("Read.");
  });
  it("reads nothing for more than one file and says so", async () => {
    const a = api();
    await mount(a);
    await fire("drop", dt(fake("a.pdf"), fake("b.pdf")));
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("one receipt at a time");
  });
  it("takes a vault file dragged from Obsidian's explorer", async () => {
    const vault: PickedFile = { name: "scan.pdf", size: 3, read: async () => new ArrayBuffer(3) };
    const a = api({ drop: { vaultFile: () => vault } });
    await mount(a);
    await fire("drop", { types: ["text/plain"], files: [], dropEffect: "none" });
    expect(a.readFile).toHaveBeenCalledWith(vault);
  });
  it("leaves other drags (text) alone and does nothing without the desktop hook", async () => {
    const a = api();
    await mount(a);
    const e = await fire("drop", { types: ["text/plain"], files: [], dropEffect: "none" });
    expect(e.defaultPrevented).toBe(false);
    expect(a.readFile).not.toHaveBeenCalled();
    const b = api({ drop: undefined });
    await mount(b);
    const f = await fire("drop", dt(fake("bon.pdf")));
    expect(f.defaultPrevented).toBe(false);
    expect(b.readFile).not.toHaveBeenCalled();
  });
});
