// @vitest-environment jsdom
// Obsidian's native buttons over cooking mode and the full-screen card (#714): the marker on the body.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { installDomPolyfill } from "../dev/domPolyfill";
import { coverWhileShown, onScreen, removeNativeChromeCovers } from "../src/nativeCover";
import { CardScreen } from "../src/ui/cardScreen";
import { CookingMode } from "../src/ui/cookingMode";
import type { Card } from "../src/cardsNote";
import type { CardsApi } from "../src/ui/cardsUi";
import type { RecipeView } from "../src/types";

/** The observers of the fake, one per covered layer; `show` reports how much of the layer is on screen. */
let observers: Fake[] = [];
class Fake {
  target: Element | undefined;
  constructor(private report: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe(el: Element) {
    this.target = el;
  }
  disconnect() {
    this.target = undefined;
  }
  show(ratio: number) {
    if (!this.target) return;
    const entry = { isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry;
    this.report([entry], this as unknown as IntersectionObserver);
  }
}

/** What Obsidian looks at: direct children of the body with a non-empty data-covers-native-chrome. */
const covers = () => Array.from(document.body.children).filter((el) => (el as HTMLElement).dataset.coversNativeChrome);

beforeAll(() => {
  installDomPolyfill();
});
beforeEach(() => {
  observers = [];
  vi.stubGlobal("IntersectionObserver", Fake);
});
afterEach(() => {
  removeNativeChromeCovers();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const layer = () => document.body.appendChild(document.createElement("div")).appendChild(document.createElement("div"));

describe("onScreen", () => {
  it("counts a layer of which at least half is visible", () => {
    expect(onScreen({ isIntersecting: true, intersectionRatio: 1 })).toBe(true);
    expect(onScreen({ isIntersecting: true, intersectionRatio: 0.5 })).toBe(true);
    expect(onScreen({ isIntersecting: true, intersectionRatio: 0.2 })).toBe(false);
    expect(onScreen({ isIntersecting: false, intersectionRatio: 0 })).toBe(false);
  });
});

describe("coverWhileShown", () => {
  it("puts a marker on the body while the layer is on screen and takes it away again", () => {
    const stop = coverWhileShown(layer());
    observers[0].show(1);
    observers[0].show(1);
    expect(covers()).toHaveLength(1);
    observers[0].show(0); // another tab in front
    expect(covers()).toHaveLength(0);
    observers[0].show(1);
    expect(covers()).toHaveLength(1);
    stop();
    expect(covers()).toHaveLength(0);
    observers[0].show(1);
    expect(covers()).toHaveLength(0);
  });

  it("gives each layer its own marker", () => {
    const first = coverWhileShown(layer());
    coverWhileShown(layer());
    observers.forEach((o) => o.show(1));
    expect(covers()).toHaveLength(2);
    first();
    expect(covers()).toHaveLength(1);
  });

  it("removeNativeChromeCovers takes every marker away (plugin unload)", () => {
    coverWhileShown(layer());
    coverWhileShown(layer());
    observers.forEach((o) => o.show(1));
    removeNativeChromeCovers();
    observers.forEach((o) => o.show(1));
    expect(covers()).toHaveLength(0);
  });

  it("covers nothing where the browser cannot tell whether the layer is on screen", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    coverWhileShown(layer())();
    expect(covers()).toHaveLength(0);
  });
});

describe("the layers", () => {
  const card: Card = { name: "Shop", number: "4006381333931", type: "ean13", photo: "" };
  const recipe = { title: "Pancakes", ingredients: [], steps: [{ text: "Mix." }] } as unknown as RecipeView;
  const cases = [
    ["full-screen card", () => h(CardScreen, { card, api: {} as CardsApi, onClose: () => {} })],
    [
      "cooking mode",
      () =>
        h(CookingMode, {
          r: recipe,
          step: 0,
          faktor: 1,
          onStep: () => {},
          onCloseView: () => {},
          onTimer: () => {},
          onAttempt: () => {},
          onKeepAwake: () => Promise.resolve(false),
        }),
    ],
  ] as const;

  it.each(cases)("%s: marker while open, gone after unmounting", async (_, node) => {
    const root = document.body.appendChild(document.createElement("div"));
    await act(() => render(node(), root));
    expect(observers).toHaveLength(1);
    expect(observers[0].target).toBe(root.firstElementChild);
    observers[0].show(1);
    expect(covers()).toHaveLength(1);
    await act(() => render(null, root));
    expect(covers()).toHaveLength(0);
  });
});
