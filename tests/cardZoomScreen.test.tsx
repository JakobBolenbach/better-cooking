// @vitest-environment jsdom
// Zooming the code on the full screen of a card (#731): keys, double tap, reset button. Invented card numbers only.
import { describe, expect, it } from "vitest";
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
const pointer = (type: string, x: number, y: number) => {
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(e, "pointerId", { value: 1 });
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
