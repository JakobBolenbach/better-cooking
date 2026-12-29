// @vitest-environment jsdom
// The full screen of a card when the phone is turned or the card changes while zoomed (#731): which device turns a
// portrait photo, what stays zoomed, and where the reset button stands. Invented card numbers only.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CardScreen } from "../src/ui/cardScreen";
import type { CardsApi } from "../src/ui/cardsUi";
import type { Card } from "../src/cardsNote";
import { useGuide } from "./setupHarness";

const g = useGuide();

const BARCODE: Card = { name: "Shop", number: "4006381333931", type: "ean13", photo: "" };
const PHOTO: Card = { name: "Shop", number: "", type: "", photo: "a.png" };
const apiFor = (mobile: boolean) =>
  ({ mobile, photoUrl: (target: string) => (target === "gone.png" ? null : `app://${target}`) }) as unknown as CardsApi;

const q = <T extends Element = HTMLElement>(sel: string) => g.root.querySelector<T>(sel);
const reset = () => q('button[aria-label="Reset zoom"]');
const show = (card: Card, mobile = true) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(CardScreen, { card, api: apiFor(mobile), onClose: () => undefined }), g.root));
};
const press = (key: string) =>
  act(() => {
    q(".rz-kk-voll")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
const sized = (el: Element, sizes: Record<string, number>) => {
  for (const [key, value] of Object.entries(sizes)) Object.defineProperty(el, key, { value, configurable: true });
};

/** ResizeObservers that fire one after the other with a render in between, in the order they were made, as a browser does. */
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
  return async () => {
    for (const fn of [...calls]) await act(() => fn());
  };
}

async function screen(resize: () => Promise<void>, width: number, height: number) {
  const full = { clientWidth: width, clientHeight: height };
  const middle = { clientWidth: width, clientHeight: height - 100, offsetWidth: width, offsetHeight: height - 100 };
  sized(q(".rz-kk-voll")!, full);
  sized(q(".rz-kk-voll-mitte")!, middle);
  await resize();
}
const load = (width = 600, height = 900) =>
  act(() => {
    const img = q("img")!;
    sized(img, { naturalWidth: width, naturalHeight: height });
    img.dispatchEvent(new Event("load"));
  });
const transforms = () =>
  [...g.root.querySelectorAll<HTMLElement>(".rz-kk-voll-mitte *")].map((el) => el.style.transform);
const scaled = () => transforms().filter((t) => t.includes("scale("));
const turn = () => /rotate\((-?\d+)deg\)/.exec(q("img")!.style.transform)?.[1];

afterEach(() => vi.unstubAllGlobals());

describe("a portrait photo on a screen in landscape", () => {
  it("is turned on a phone and never on a computer", async () => {
    const resize = observers();
    await show(PHOTO, false);
    await screen(resize, 844, 390);
    await load();
    expect(q(".rz-kk-voll-gedreht")).toBeNull();
    await show(PHOTO, true);
    expect(q(".rz-kk-voll-gedreht")).not.toBeNull();
    expect(turn()).toBe("-90");
  });

  it("follows the way the phone is turned", async () => {
    const resize = observers();
    const orientation = Object.assign(new EventTarget(), { angle: 270 });
    Object.defineProperty(window.screen, "orientation", { value: orientation, configurable: true });
    await show(PHOTO);
    await screen(resize, 844, 390);
    await load();
    expect(turn()).toBe("90");
    await press("+");
    orientation.angle = 90;
    await act(() => void orientation.dispatchEvent(new Event("change")));
    expect(turn()).toBe("-90");
    expect(reset()).toBeNull();
    expect(scaled()).toEqual([]);
    Reflect.deleteProperty(window.screen, "orientation");
  });

  it("leaves no zoom behind when the phone is turned while zoomed, and back", async () => {
    const resize = observers();
    await show(PHOTO);
    await screen(resize, 390, 844);
    await load();
    await press("+");
    expect(scaled()).toHaveLength(1);
    await screen(resize, 844, 390);
    expect(reset()).toBeNull();
    expect(scaled()).toEqual([]);
    expect(turn()).toBe("-90");
    await press("+");
    await screen(resize, 390, 844);
    expect(scaled()).toEqual([]);
    await screen(resize, 844, 390);
    expect(scaled()).toEqual([]);
  });
});

describe("another number or photo under the same name", () => {
  it("starts unzoomed and forgets the size of the old photo", async () => {
    const resize = observers();
    await show(PHOTO);
    await screen(resize, 844, 390);
    await load();
    await press("+");
    await show({ ...PHOTO, photo: "b.png" });
    expect(reset()).toBeNull();
    expect(scaled()).toEqual([]);
    expect(q(".rz-kk-voll-gedreht")).toBeNull();
    expect(q("img")!.style.visibility).toBe("hidden");
  });

  it("takes the zoom back for a new number", async () => {
    await show(BARCODE);
    await press("+");
    await show({ ...BARCODE, number: "4012345678901" });
    expect(reset()).toBeNull();
    expect(scaled()).toEqual([]);
  });
});

describe("what the zoom takes and costs", () => {
  const twoFingers = () => {
    const e = new Event("touchmove", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "touches", { value: { length: 2 } });
    void act(() => void q(".rz-kk-voll-mitte")!.dispatchEvent(e));
    return e;
  };

  it("leaves two fingers to the page where there is nothing to zoom", async () => {
    await show({ ...PHOTO, photo: "gone.png" });
    expect(twoFingers().defaultPrevented).toBe(false);
    await show(BARCODE);
    expect(twoFingers().defaultPrevented).toBe(true);
  });

  it("measures once for a run of wheel events", async () => {
    await show(BARCODE);
    const measured = [q(".rz-kk-voll-mitte")!, q(".rz-kk-voll-zoom")!].map((el) =>
      vi.spyOn(el, "getBoundingClientRect"),
    );
    const calls = () => measured.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
    const wheel = () =>
      act(() => {
        const e = new WheelEvent("wheel", { deltaY: -40, ctrlKey: true, bubbles: true, cancelable: true });
        q(".rz-kk-voll-mitte")!.dispatchEvent(e);
      });
    await wheel();
    const first = calls();
    await wheel();
    await wheel();
    expect(calls()).toBe(first);
    expect(reset()).not.toBeNull();
  });
});

describe("the reset button", () => {
  it("stands in the header before the cross, in a place that is kept for it", async () => {
    await show(BARCODE);
    const before = q(".rz-kk-voll-tasten")!.children.length;
    await press("+");
    const buttons = q(".rz-kk-voll-tasten")!.children;
    expect(buttons).toHaveLength(before);
    expect(buttons[0]).toBe(reset());
    expect(buttons[1]).toBe(q(".rz-kk-voll-zu"));
  });
});
