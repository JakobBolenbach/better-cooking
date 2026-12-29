// @vitest-environment jsdom
// Zooming the code on the full screen of a card (#731): keys, double tap, pinch, reset button, and what stays with the
// page while unzoomed. Invented card numbers only.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CardScreen } from "../src/ui/cardScreen";
import type { CardsApi } from "../src/ui/cardsUi";
import type { Card } from "../src/cardsNote";
import { useGuide } from "./setupHarness";

const g = useGuide();

const CARD: Card = { name: "Shop", number: "4006381333931", type: "ean13", photo: "p.png" };
const api = { photoUrl: () => "data:image/png;base64,AA==" } as unknown as CardsApi;

const mount = () => {
  g.root.classList.add("rz-app");
  return act(() => render(h(CardScreen, { card: CARD, api, onClose: () => undefined }), g.root));
};
const q = <T extends Element = HTMLElement>(sel: string) => g.root.querySelector<T>(sel);
const code = () => q<SVGElement>(".rz-kk-voll-zoom")!;
const reset = () => q('button[aria-label="Reset zoom"]');
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    q(".rz-kk-voll")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
const pointer = (type: string, x: number, y: number, id = 1) => {
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(e, "pointerId", { value: id });
  return e;
};
const tapAt = (x: number, y: number) =>
  act(() => {
    const middle = q(".rz-kk-voll-mitte")!;
    middle.dispatchEvent(pointer("pointerdown", x, y));
    middle.dispatchEvent(pointer("pointerup", x, y));
  });

describe("zoom on the full screen of a card", () => {
  it("zooms with + and shows a reset button that takes it back", async () => {
    await mount();
    expect(reset()).toBeNull();
    await press("+");
    expect(code().style.transform).toContain("scale(1.5)");
    await act(() => reset()!.click());
    expect(code().style.transform).toBe("");
    expect(reset()).toBeNull();
    expect(document.activeElement).toBe(q(".rz-kk-voll-zu"));
  });

  it("leaves Ctrl and + to Obsidian", async () => {
    await mount();
    await press("+", { ctrlKey: true });
    expect(reset()).toBeNull();
  });

  it("zooms in on a double tap and out on the next", async () => {
    await mount();
    await tapAt(100, 100);
    expect(reset()).toBeNull();
    await tapAt(100, 100);
    expect(code().style.transform).toContain("scale(2.5)");
    await tapAt(100, 100);
    await tapAt(100, 100);
    expect(code().style.transform).toBe("");
  });

  it("starts unzoomed again when code and photo are switched", async () => {
    await mount();
    await press("+");
    await act(() => q(".rz-kk-voll-knopf")!.click());
    expect(reset()).toBeNull();
    expect(code().style.transform).toBe("");
  });
});

/** Calls every ResizeObserver, as the browser does after a change of size. */
function observers() {
  const calls: (() => void)[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: () => void) {
        calls.push(fn);
      }
      observe() {}
      disconnect() {}
    },
  );
  return () => act(() => calls.forEach((fn) => fn()));
}
const sized = (el: Element, sizes: Record<string, number>) => {
  for (const [key, value] of Object.entries(sizes)) Object.defineProperty(el, key, { value, configurable: true });
};
const send = (target: Element, e: Event) => {
  void act(() => void target.dispatchEvent(e));
  return e;
};
const touch = (type: string, fingers: number) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "touches", { value: { length: fingers } });
  return e;
};

describe("the unzoomed full screen of a card", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("takes neither a one-finger press nor its move from the page", async () => {
    await mount();
    const middle = q(".rz-kk-voll-mitte")!;
    const seen: string[] = [];
    g.root.addEventListener("touchmove", () => seen.push("touchmove"));
    expect(send(middle, pointer("pointerdown", 10, 10)).defaultPrevented).toBe(false);
    expect(send(middle, pointer("pointermove", 60, 10)).defaultPrevented).toBe(false);
    expect(send(middle, touch("touchmove", 1)).defaultPrevented).toBe(false);
    expect(seen).toEqual(["touchmove"]);
  });

  it("pinches when the first finger moved before the second came, also from the number", async () => {
    await mount();
    const middle = q(".rz-kk-voll-mitte")!;
    send(q(".rz-kk-voll-nummer")!, pointer("pointerdown", 100, 100, 1));
    send(middle, pointer("pointermove", 80, 100, 1));
    send(middle, pointer("pointerdown", 180, 100, 2));
    send(middle, pointer("pointermove", 280, 100, 2));
    expect(code().style.transform).toContain("scale(2)");
  });

  it("starts unzoomed again when the screen changes its size, but not for a scroll bar that goes", async () => {
    const resize = observers();
    await mount();
    const middle = q(".rz-kk-voll-mitte")!;
    sized(middle, { offsetWidth: 390, offsetHeight: 600, clientWidth: 375, clientHeight: 600 });
    await resize();
    await press("+");
    sized(middle, { clientWidth: 390 });
    await resize();
    expect(reset()).not.toBeNull();
    sized(middle, { offsetWidth: 844, offsetHeight: 300 });
    await resize();
    expect(reset()).toBeNull();
  });

  it("leaves scrolling to the browser only while the middle has something to scroll", async () => {
    const resize = observers();
    await mount();
    const middle = q(".rz-kk-voll-mitte")!;
    expect(middle.hasAttribute("data-rollt")).toBe(false);
    sized(middle, { scrollHeight: 500, clientHeight: 300 });
    await resize();
    expect(middle.hasAttribute("data-rollt")).toBe(true);
    const css = readFileSync("src/plugin.css", "utf8");
    expect(css).toMatch(/\.rz-kk-voll-mitte\.zoombar \{\s*touch-action: none;/);
    expect(css).toMatch(/\.zoombar\[data-rollt\] \{\s*touch-action: pan-x pan-y;/);
  });

  it("has the reset button after the close cross, as it stands on the screen", async () => {
    await mount();
    await press("+");
    expect(q(".rz-kk-voll-zu")!.compareDocumentPosition(reset()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // In landscape the header runs upwards, so the order property keeps the cross on top.
    const css = readFileSync("src/plugin.css", "utf8");
    expect(css).toMatch(/\.quer \.rz-kk-voll-zu \{\s*order: 2;/);
    expect(css).toMatch(/\.quer \.rz-kk-voll-ganz \{\s*position: static;\s*order: 1;/);
  });
});
