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

const mount = (a: ReceiptsApi) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
};
const fake = (name: string) => ({ name, size: 4, type: "image/png", arrayBuffer: async () => new ArrayBuffer(4) });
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

/** The window's own navigator is the one the button reads (the page may live in a popout window). */
const setNavigator = (over: Record<string, unknown>) => {
  const nav = document.defaultView!.navigator;
  for (const [k, v] of Object.entries(over)) Object.defineProperty(nav, k, { value: v, configurable: true });
};
afterEach(() => {
  const nav = document.defaultView!.navigator;
  for (const k of ["clipboard", "permissions"]) delete (nav as unknown as Record<string, unknown>)[k];
  document.querySelectorAll(".workspace-leaf, .modal-container").forEach((e) => e.remove());
});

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
  it("leaves pasted text to the text field, also when a picture of it is on the clipboard", async () => {
    const a = api();
    await mount(a);
    await act(async () => {
      (g.root.querySelector(".rz-bon-text button") as HTMLElement).click();
    });
    const field = g.root.querySelector("textarea")!;
    const text = await paste(field, { types: ["text/plain"], getData: () => "x" });
    expect(text.defaultPrevented).toBe(false);
    const both = await paste(field, { files: [fake("image.png")], types: ["text/plain", "Files"], getData: () => "x" });
    expect(both.defaultPrevented).toBe(false);
    expect(a.readFile).not.toHaveBeenCalled();
  });
  it("opens the text field with a text pasted elsewhere on the page, not the picture next to it", async () => {
    const a = api();
    await mount(a);
    expect(g.root.querySelector("textarea")).toBeNull();
    const e = await paste(g.root.querySelector(".rz-bon-import")!, {
      files: [fake("image.png")],
      types: ["text/plain", "Files"],
      getData: () => "REWE 1,00",
    });
    expect(e.defaultPrevented).toBe(true);
    expect((g.root.querySelector("textarea") as HTMLTextAreaElement).value).toBe("REWE 1,00");
    expect(a.readFile).not.toHaveBeenCalled();
  });
  it("leaves a paste of the body alone when the page is not the tab in front", async () => {
    const a = api();
    g.root.classList.add("workspace-leaf");
    await mount(a);
    const away = await paste(document.body, { files: [fake("image.png")], types: ["Files"] });
    expect(away.defaultPrevented).toBe(false);
    g.root.classList.add("mod-active");
    const front = await paste(document.body, { files: [fake("image.png")], types: ["Files"] });
    expect(front.defaultPrevented).toBe(true);
    g.root.classList.remove("mod-active");
    g.root.style.display = "none";
    const hidden = await paste(document.body, { files: [fake("image.png")], types: ["Files"] });
    expect(hidden.defaultPrevented).toBe(false);
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("reads one picture when the paste repeats before the page shows that it is busy", async () => {
    let done: (v: unknown) => void = () => undefined;
    const a = api({ readFile: vi.fn(() => new Promise((r) => (done = r))) as never });
    await mount(a);
    const box = g.root.querySelector(".rz-bon-import")!;
    const e1 = new Event("paste", { bubbles: true, cancelable: true });
    const e2 = new Event("paste", { bubbles: true, cancelable: true });
    for (const e of [e1, e2])
      Object.defineProperty(e, "clipboardData", { value: { files: [fake("image.png")], types: ["Files"] } });
    await act(async () => {
      box.dispatchEvent(e1);
      box.dispatchEvent(e2);
    });
    expect(a.readFile).toHaveBeenCalledTimes(1);
    await act(async () => done({ ok: false, message: "x" }));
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
  const blob = { size: 4, arrayBuffer: async () => new ArrayBuffer(4), text: async () => "" };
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
  it("is there on a phone (no drop), reads the clipboard of the page's window on the tap only, and is busy meanwhile", async () => {
    let answer: (v: unknown) => void = () => undefined;
    setNavigator({
      clipboard: { read: () => new Promise((r) => (answer = r)) },
    });
    const a = api({ drop: undefined });
    await mount(a);
    expect(a.readFile).not.toHaveBeenCalled();
    await tap();
    expect(byLabel("Paste picture")!.disabled).toBe(true);
    await act(async () => {
      answer([{ types: ["image/png"], getType: async () => blob }]);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(a.readFile).toHaveBeenCalledTimes(1);
    expect(g.root.textContent).toContain("Google Gemini");
  });
  it("does nothing visible when the read is refused or dismissed, and the button stays", async () => {
    setNavigator({ clipboard: { read: async () => Promise.reject(new Error("NotAllowedError")) } });
    const a = api({ drop: undefined });
    await mount(a);
    await tap();
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector('[role="alert"]')).toBeNull();
    expect(g.root.querySelector(".rz-leise[role=status]")).toBeNull();
    expect(byLabel("Paste picture")!.disabled).toBe(false);
    expect(g.root.querySelector("[data-paste-target]")).toBeNull();
  });
  it("says so quietly when the clipboard holds no picture, and not any more after the next try", async () => {
    let types = ["text/plain"];
    setNavigator({ clipboard: { read: async () => [{ types, getType: async () => blob }] } });
    const a = api({ drop: undefined });
    await mount(a);
    await tap();
    const line = g.root.querySelector(".rz-leise[role=status]");
    expect(line?.textContent).toBe("There is no picture on the clipboard.");
    expect(g.root.querySelector(".rz-hinweis-warn")).toBeNull();
    types = ["image/png"];
    await tap();
    expect(g.root.querySelector(".rz-leise[role=status]")).toBeNull();
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("is an editable surface that looks like the button only where there is no clipboard.read", async () => {
    setNavigator({});
    await mount(api({ drop: undefined }));
    expect(byLabel("Paste picture")).toBeUndefined();
    const surface = g.root.querySelector<HTMLElement>("[data-paste-target]")!;
    expect(surface.getAttribute("contenteditable")).toBe("true");
    expect(surface.getAttribute("role")).toBe("textbox");
    expect(surface.getAttribute("inputmode")).toBe("none");
    expect(surface.getAttribute("aria-label")).toBe("Paste picture");
    expect(surface.getAttribute("data-label")).toBe("Paste picture");
    expect(surface.className).toContain("rz-knopf");
    expect(surface.textContent).toBe("");
    // No instruction text anywhere.
    expect(g.root.textContent).not.toMatch(/long-press|Long-press/i);
    surface.textContent = "x";
    await act(async () => void surface.dispatchEvent(new Event("input", { bubbles: true })));
    expect(surface.textContent).toBe("");
  });
  it("takes a picture pasted into the surface, and hands a text to the text field", async () => {
    setNavigator({});
    const a = api({ drop: undefined });
    await mount(a);
    const target = g.root.querySelector("[data-paste-target]")!;
    const text = await paste(target, { types: ["text/plain"], getData: () => "REWE 1,00" });
    expect(text.defaultPrevented).toBe(true);
    expect(g.root.querySelector("textarea")?.value).toBe("REWE 1,00");
    // A picture copied in Safari carries its address as text: the picture wins in the surface.
    await paste(g.root.querySelector("[data-paste-target]")!, {
      files: [fake("image.png")],
      types: ["text/plain", "Files"],
      getData: () => "https://example.org/a.png",
    });
    expect(a.readFile).toHaveBeenCalledTimes(1);
  });
  it("takes nothing from an answer that comes after the page has gone", async () => {
    let answer: (v: unknown) => void = () => undefined;
    setNavigator({ clipboard: { read: () => new Promise((r) => (answer = r)) } });
    const a = api({ drop: undefined });
    await mount(a);
    await tap();
    await act(() => render(null, g.root));
    await act(async () => {
      answer([{ types: ["image/png"], getType: async () => blob }]);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(a.readFile).not.toHaveBeenCalled();
  });
});

describe("the chosen file and where a paste is taken (#537)", () => {
  it("takes a paste whose target is the tab around the page, only while that tab is the one in front", async () => {
    const leaf = document.createElement("div");
    leaf.className = "workspace-leaf";
    g.root.replaceWith(leaf);
    leaf.append(g.root);
    const a = api();
    await mount(a);
    const away = await paste(leaf, { files: [fake("image.png")], types: ["Files"] });
    expect(away.defaultPrevented).toBe(false);
    leaf.classList.add("mod-active");
    const front = await paste(leaf, { files: [fake("image.png")], types: ["Files"] });
    expect(front.defaultPrevented).toBe(true);
    expect(a.readFile).toHaveBeenCalledTimes(1);
    // An element beside the page (not around it) is never ours.
    const other = document.createElement("div");
    document.body.append(other);
    const beside = await paste(other, { files: [fake("image.png")], types: ["Files"] });
    other.remove();
    expect(beside.defaultPrevented).toBe(false);
  });
  it("shows the pasted picture as the chosen file in place of the drop zone, and Remove gives the zone back", async () => {
    const was = Object.getOwnPropertyDescriptors(URL);
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    try {
      const a = api();
      await mount(a);
      expect(g.root.querySelector(".rz-bon-zone")).not.toBeNull();
      await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("image.png")], types: ["Files"] });
      const card = g.root.querySelector(".rz-bon-gewaehlt")!;
      expect(card.textContent).toContain("Pasted picture");
      expect(card.querySelector("img")?.getAttribute("src")).toBe("blob:x");
      expect(g.root.querySelector(".rz-bon-zone")).toBeNull();
      // The note is quiet, the ways to a file and the text row are away, the announcement is made.
      expect(g.root.querySelector(".rz-hinweis-warn")).toBeNull();
      expect(g.root.querySelector(".rz-bon-gewaehlt-hinweis")?.textContent).toBe("This is a picture.");
      expect(byLabel("Choose from Obsidian")).toBeUndefined();
      expect(g.root.querySelector(".rz-bon-text")).toBeNull();
      expect(g.root.querySelector('.rz-sr[role="status"]')?.textContent).toBe("Picture chosen: Pasted picture");
      await act(async () => byLabel("Remove")!.click());
      expect(revoke).toHaveBeenCalledWith("blob:x");
      expect(g.root.querySelector(".rz-bon-gewaehlt")).toBeNull();
      expect(g.root.querySelector(".rz-bon-zone")).not.toBeNull();
      expect(document.activeElement).toBe(g.root.querySelector(".rz-bon-zone"));
      expect(g.root.textContent).not.toContain("Google Gemini");
    } finally {
      for (const k of ["createObjectURL", "revokeObjectURL"] as const)
        if (was[k]) Object.defineProperty(URL, k, was[k]);
        else delete (URL as unknown as Record<string, unknown>)[k];
    }
  });
  it("keeps a reader error of a text PDF as a warning, and the PDF's own name", async () => {
    const pdf = { name: "rewe.pdf", data: new ArrayBuffer(2048), kind: "pdf" as const, fileKind: "pdf" as const };
    const a = api({
      readFile: vi.fn(async () => ({ ok: false as const, message: "The total is wrong.", aiSource: pdf })),
    });
    await mount(a);
    await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("rewe.pdf")], types: ["Files"] });
    expect(g.root.querySelector(".rz-bon-gewaehlt")?.textContent).toContain("rewe.pdf");
    expect(g.root.querySelector(".rz-bon-gewaehlt")?.textContent).toContain("2 KB");
    expect(g.root.querySelector(".rz-hinweis-warn")?.textContent).toContain("The total is wrong.");
    expect(g.root.querySelector(".rz-bon-gewaehlt-hinweis")).toBeNull();
  });
  it("takes a paste of the tab around the page not while a dialog is open", async () => {
    const leaf = document.createElement("div");
    leaf.className = "workspace-leaf mod-active";
    g.root.replaceWith(leaf);
    leaf.append(g.root);
    const modal = document.createElement("div");
    modal.className = "modal-container";
    document.body.append(modal);
    const a = api();
    await mount(a);
    const blocked = await paste(leaf, { files: [fake("image.png")], types: ["Files"] });
    modal.remove();
    expect(blocked.defaultPrevented).toBe(false);
    const free = await paste(leaf, { files: [fake("image.png")], types: ["Files"] });
    expect(free.defaultPrevented).toBe(true);
  });
  it("makes the drop zone a button: focus and the device choice on a click, Enter and Space, not while a read runs", async () => {
    let done: (v: unknown) => void = () => undefined;
    const a = api({ readFile: vi.fn(() => new Promise((r) => (done = r))) as never });
    await mount(a);
    const zone = g.root.querySelector<HTMLElement>(".rz-bon-zone")!;
    expect(zone.getAttribute("role")).toBe("button");
    expect(zone.getAttribute("aria-label")).toBe("Choose a PDF or picture");
    expect(zone.tabIndex).toBe(0);
    const click = vi.spyOn(g.root.querySelector<HTMLInputElement>('input[type="file"]')!, "click");
    await act(async () => zone.click());
    expect(document.activeElement).toBe(zone);
    expect(click).toHaveBeenCalledTimes(1);
    for (const key of ["Enter", " "])
      await act(async () => {
        zone.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    expect(click).toHaveBeenCalledTimes(3);
    await paste(g.root.querySelector(".rz-bon-import")!, { files: [fake("image.png")], types: ["Files"] });
    await act(async () => zone.click());
    expect(click).toHaveBeenCalledTimes(3);
    await act(async () => done({ ok: false, message: "x" }));
  });
});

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
