// @vitest-environment jsdom
// Ctrl+V on the import page whatever was clicked last (issue #548): the focus on the page root and the key fallback. Invented data only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { api, fake, setNavigator, usePasteKit } from "./receiptsPasteKit";

const { g, mount, paste } = usePasteKit();
describe("Ctrl+V whatever was clicked last (#548)", () => {
  const blob = { size: 4, arrayBuffer: async () => new ArrayBuffer(4), text: async () => "" };
  const picture = { read: vi.fn(async () => [{ types: ["image/png"], getType: async () => blob }]) };
  const key = async (target: Element, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true, cancelable: true, ...init });
    await act(async () => {
      target.dispatchEvent(e);
      await new Promise((r) => setTimeout(r, 250));
    });
  };
  const inLeaf = () => {
    const leaf = document.createElement("div");
    leaf.className = "workspace-leaf mod-active";
    g.root.replaceWith(leaf);
    leaf.append(g.root);
    return leaf;
  };
  it("focuses the page root on a pointerdown outside fields and buttons, without scrolling, and leaves those alone", async () => {
    await mount(api());
    const page = g.root.querySelector<HTMLElement>(".rz-bon-seite")!;
    expect(page.getAttribute("tabindex")).toBe("-1");
    const focus = vi.spyOn(page, "focus");
    const down = (el: Element) => el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await act(async () => void down(g.root.querySelector(".rz-ue-info")!));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(page);
    focus.mockClear();
    await act(async () => (g.root.querySelector(".rz-bon-text button") as HTMLElement).click());
    for (const el of [g.root.querySelector("textarea")!, g.root.querySelector(".rz-bon-text button")!]) {
      await act(async () => void down(el));
    }
    expect(focus).not.toHaveBeenCalled();
  });
  it("reads the clipboard when the key is not followed by a paste event, and takes the picture", async () => {
    setNavigator({ clipboard: picture });
    inLeaf();
    const a = api();
    await mount(a);
    await key(g.root.querySelector(".rz-ue-info")!);
    expect(picture.read).toHaveBeenCalledTimes(1);
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("does not read when the paste event follows the key", async () => {
    picture.read.mockClear();
    setNavigator({ clipboard: picture });
    inLeaf();
    const a = api();
    await mount(a);
    const el = g.root.querySelector(".rz-ue-info")!;
    const down = new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      el.dispatchEvent(down);
      await new Promise((r) => setTimeout(r, 20));
    });
    await paste(el, { files: [fake("image.png")], types: ["Files"] });
    await new Promise((r) => setTimeout(r, 250));
    expect(picture.read).not.toHaveBeenCalled();
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("opens the text field with a text read from the clipboard", async () => {
    setNavigator({
      clipboard: {
        read: async () => [{ types: ["text/plain"], getType: async () => ({ text: async () => "REWE 1,00" }) }],
      },
    });
    inLeaf();
    await mount(api());
    await key(g.root.querySelector(".rz-ue-info")!);
    expect(g.root.querySelector("textarea")?.value).toBe("REWE 1,00");
  });
  it("does not read in a field, in a tab not in front, with a dialog open, while busy, or for another key", async () => {
    picture.read.mockClear();
    setNavigator({ clipboard: picture });
    const leaf = inLeaf();
    let done: (v: unknown) => void = () => undefined;
    const a = api({ readFile: vi.fn(() => new Promise((r) => (done = r))) as never });
    await mount(a);
    await act(async () => (g.root.querySelector(".rz-bon-text button") as HTMLElement).click());
    await key(g.root.querySelector("textarea")!);
    leaf.classList.remove("mod-active");
    await key(g.root.querySelector(".rz-ue-info")!);
    leaf.classList.add("mod-active");
    const modal = document.createElement("div");
    modal.className = "modal-container";
    document.body.append(modal);
    await key(g.root.querySelector(".rz-ue-info")!);
    modal.remove();
    await key(g.root.querySelector(".rz-ue-info")!, { key: "c" });
    await key(g.root.querySelector(".rz-ue-info")!, { ctrlKey: false });
    expect(picture.read).not.toHaveBeenCalled();
    // Busy: a read is on its way.
    await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("image.png")], types: ["Files"] });
    await key(g.root.querySelector(".rz-ue-info")!);
    expect(picture.read).not.toHaveBeenCalled();
    await act(async () => done({ ok: false, message: "x" }));
  });
  it("does nothing, visibly, when the clipboard cannot be read", async () => {
    setNavigator({ clipboard: { read: async () => Promise.reject(new Error("NotAllowedError")) } });
    inLeaf();
    const a = api();
    await mount(a);
    await key(g.root.querySelector(".rz-ue-info")!);
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')).toBeNull();
  });
});
