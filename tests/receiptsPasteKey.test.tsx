// @vitest-environment jsdom
// Ctrl+V on the import page whatever was clicked last (issue #548): the focus on the page root and the key fallback. Invented data only.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { render } from "preact";
import { api, fake, setNavigator, usePasteKit } from "./receiptsPasteKit";

const { g, mount, paste } = usePasteKit();

const blob = { size: 4, arrayBuffer: async () => new ArrayBuffer(4), text: async () => "REWE 1,00" };
const read = vi.fn();
const clipboard = (...types: string[]) => {
  read.mockImplementation(async () => [{ types, getType: async () => blob }]);
  setNavigator({ clipboard: { read } });
};
beforeEach(() => {
  read.mockReset();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A keydown Ctrl+V at `target`, then `ms` of waiting (the page waits 150 ms for its paste event). */
const key = async (target: Element, init: KeyboardEventInit = {}, ms = 250) => {
  const e = new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true, cancelable: true, ...init });
  await act(async () => {
    target.dispatchEvent(e);
    await wait(ms);
  });
  return e;
};
const inLeaf = () => {
  const leaf = document.createElement("div");
  leaf.className = "workspace-leaf mod-active";
  g.root.replaceWith(leaf);
  leaf.append(g.root);
  return leaf;
};
const info = () => g.root.querySelector(".rz-ue-info")!;

describe("the focus on the page root", () => {
  const down = (el: Element, pointerType = "mouse") => {
    const e = new Event("pointerdown", { bubbles: true });
    Object.defineProperty(e, "pointerType", { value: pointerType });
    return act(async () => void el.dispatchEvent(e));
  };
  it("goes to the page root on a mouse pointerdown outside fields and buttons, without scrolling", async () => {
    await mount(api());
    const page = g.root.querySelector<HTMLElement>(".rz-bon-seite")!;
    expect(page.getAttribute("tabindex")).toBe("-1");
    expect(page.getAttribute("role")).toBe("region");
    expect(page.getAttribute("aria-labelledby")).toBe("rz-titel");
    const focus = vi.spyOn(page, "focus");
    await down(info());
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(page);
  });
  it("is left alone by a touch, a field and a button", async () => {
    await mount(api());
    const page = g.root.querySelector<HTMLElement>(".rz-bon-seite")!;
    const focus = vi.spyOn(page, "focus");
    await down(info(), "touch");
    await act(async () => (g.root.querySelector(".rz-bon-text button") as HTMLElement).click());
    await down(g.root.querySelector("textarea")!);
    await down(g.root.querySelector(".rz-bon-text button")!);
    expect(focus).not.toHaveBeenCalled();
  });
  it("is undone when the page goes", async () => {
    await mount(api());
    const page = g.root.querySelector<HTMLElement>(".rz-bon-seite")!;
    await act(() => render(null, g.root));
    expect(page.getAttribute("tabindex")).toBeNull();
    expect(page.getAttribute("role")).toBeNull();
  });
});

describe("Ctrl+V without a paste event (the key fallback)", () => {
  it("reads the clipboard when no paste event follows and takes the picture", async () => {
    clipboard("image/png");
    inLeaf();
    const a = api();
    await mount(a);
    await key(info());
    expect(read).toHaveBeenCalledTimes(1);
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("takes Cmd+V and the physical key V of a non-Latin layout", async () => {
    clipboard("image/png");
    inLeaf();
    const a = api();
    await mount(a);
    await key(info(), { ctrlKey: false, metaKey: true });
    expect(a.readFile).toHaveBeenCalledTimes(1);
    await act(async () => void g.root.querySelector<HTMLElement>(".rz-bon-seite")?.focus());
  });
  it("opens the text field with a text, and a text wins over the picture of the same item", async () => {
    clipboard("text/plain", "image/png");
    inLeaf();
    const a = api();
    await mount(a);
    await key(info());
    expect(g.root.querySelector("textarea")?.value).toBe("REWE 1,00");
    expect(a.readFile).not.toHaveBeenCalled();
  });
  it("does not read when the paste event follows the key", async () => {
    clipboard("image/png");
    inLeaf();
    const a = api();
    await mount(a);
    const down = new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      info().dispatchEvent(down);
      await wait(20);
    });
    await paste(info(), { files: [fake("image.png")], types: ["Files"] });
    await act(async () => void (await wait(250)));
    expect(read).not.toHaveBeenCalled();
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("drops the result of a read that a paste event overtakes, so that the picture is taken once", async () => {
    let answer: (v: unknown) => void = () => undefined;
    read.mockImplementation(() => new Promise((r) => (answer = r)));
    setNavigator({ clipboard: { read } });
    inLeaf();
    const a = api();
    await mount(a);
    await key(info());
    expect(read).toHaveBeenCalledTimes(1);
    await paste(info(), { files: [fake("image.png")], types: ["Files"] });
    await act(async () => {
      answer([{ types: ["image/png"], getType: async () => blob }]);
      await wait(10);
    });
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("swallows a late paste event after the fallback gave a picture, once, also into a field", async () => {
    clipboard("image/png");
    inLeaf();
    const a = api({ readFile: vi.fn(async () => ({ ok: false as const, message: "x" })) });
    await mount(a);
    await key(info());
    expect(a.readFile).toHaveBeenCalledTimes(1);
    await act(async () => (g.root.querySelector(".rz-bon-text button") as HTMLElement).click());
    const late = await paste(g.root.querySelector("textarea")!, {
      files: [fake("image.png")],
      types: ["text/plain", "Files"],
      getData: () => "x",
    });
    expect(late.defaultPrevented).toBe(true);
    expect(a.readFile).toHaveBeenCalledTimes(1);
    // Only that one: the next paste is the page's again.
    const next = await paste(g.root.querySelector("textarea")!, { types: ["text/plain"], getData: () => "x" });
    expect(next.defaultPrevented).toBe(false);
  });
  it("swallows a late paste event after the fallback gave a text, so that the text is not typed twice", async () => {
    clipboard("text/plain");
    inLeaf();
    await mount(api());
    await key(info());
    const field = g.root.querySelector("textarea")!;
    expect(field.value).toBe("REWE 1,00");
    const late = await paste(field, { types: ["text/plain"], getData: () => "REWE 1,00" });
    expect(late.defaultPrevented).toBe(true);
  });
  it("does not read in a field, in a tab not in front, with a dialog open, while busy, or for another key", async () => {
    clipboard("image/png");
    const leaf = inLeaf();
    let done: (v: unknown) => void = () => undefined;
    const a = api({ readFile: vi.fn(() => new Promise((r) => (done = r))) as never });
    await mount(a);
    await act(async () => (g.root.querySelector(".rz-bon-text button") as HTMLElement).click());
    await key(g.root.querySelector("textarea")!);
    leaf.classList.remove("mod-active");
    await key(info());
    leaf.classList.add("mod-active");
    for (const layer of ["modal-container", "rz-fenster-grund"]) {
      const modal = document.createElement("div");
      modal.className = layer;
      document.body.append(modal);
      await key(info());
      modal.remove();
    }
    await key(info(), { key: "c", code: "KeyC" });
    await key(info(), { ctrlKey: false });
    await key(info(), { ctrlKey: true, metaKey: true });
    expect(read).not.toHaveBeenCalled();
    // Busy: a read is on its way.
    await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("image.png")], types: ["Files"] });
    await key(info());
    expect(read).not.toHaveBeenCalled();
    await act(async () => done({ ok: false, message: "x" }));
  });
  it("does not read when something else handled the key meanwhile", async () => {
    clipboard("image/png");
    inLeaf();
    await mount(api());
    const e = new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      info().dispatchEvent(e);
      e.preventDefault();
      await wait(250);
    });
    expect(read).not.toHaveBeenCalled();
  });
  it("listens in the document the page was moved to (a popout window) once a render notices", async () => {
    const a = api();
    await mount(a);
    const other = document.implementation.createHTMLDocument("popout");
    other.body.append(other.adoptNode(g.root));
    await act(async () => (g.root.querySelector(".rz-bon-text button") as HTMLElement).click());
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { files: [fake("image.png")], types: ["Files"] } });
    await act(async () => {
      other.body.dispatchEvent(e);
      await wait(0);
    });
    expect(e.defaultPrevented).toBe(true);
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("does nothing, visibly, when the clipboard cannot be read", async () => {
    read.mockImplementation(() => Promise.reject(new Error("NotAllowedError")));
    setNavigator({ clipboard: { read } });
    inLeaf();
    const a = api();
    await mount(a);
    await key(info());
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')).toBeNull();
  });
});
