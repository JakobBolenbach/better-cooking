// @vitest-environment jsdom
// Obsidian's native buttons over cooking mode and the full-screen card (#714): the marker on the body.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { installDomPolyfill } from "../dev/domPolyfill";
import { coverWhileShown, mayCover, onScreen, removeNativeChromeCovers } from "../src/nativeCover";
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
  document.body.classList.add("is-phone"); // Obsidian's own class; the native interface is a phone thing
  vi.stubGlobal("IntersectionObserver", Fake);
});
afterEach(() => {
  removeNativeChromeCovers();
  document.body.replaceChildren();
  document.body.className = "";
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

describe("mayCover", () => {
  it("needs a layer on screen of a phone with no drawer open", () => {
    expect(mayCover({ shown: true, phone: true, drawerOpen: false })).toBe(true);
    expect(mayCover({ shown: false, phone: true, drawerOpen: false })).toBe(false);
    expect(mayCover({ shown: true, phone: false, drawerOpen: false })).toBe(false);
    expect(mayCover({ shown: true, phone: true, drawerOpen: true })).toBe(false);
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

  /** Obsidian's workspace element, which carries the classes of an open drawer. */
  const workspace = () => {
    const el = document.body.appendChild(document.createElement("div"));
    el.className = "workspace";
    return el;
  };
  const observed = () => new Promise((done) => setTimeout(done, 0));

  it.each(["is-primary-sidedock-open", "is-secondary-sidedock-open"])(
    "%s: the marker is gone before Obsidian's next look, although the layer has not moved",
    async (open) => {
      const ws = workspace();
      coverWhileShown(ws.appendChild(document.createElement("div")));
      observers[0].show(1);
      ws.classList.add(open);
      await Promise.resolve(); // a microtask: no timer and no intersection report in between
      expect(covers()).toHaveLength(0);
      observers[0].show(1);
      expect(covers()).toHaveLength(0);
      ws.classList.remove(open);
      await observed();
      expect(covers()).toHaveLength(1);
    },
  );

  it("covers only on a phone, and follows the body class", async () => {
    document.body.classList.remove("is-phone");
    coverWhileShown(layer());
    observers[0].show(1);
    expect(covers()).toHaveLength(0);
    document.body.classList.add("is-phone");
    await observed();
    expect(covers()).toHaveLength(1);
  });

  it("sets the attribute before the marker reaches the body (Obsidian does not watch attributes)", () => {
    coverWhileShown(layer());
    const changes = new MutationObserver(() => {});
    changes.observe(document.body, { childList: true, subtree: true, attributes: true });
    observers[0].show(1);
    const records = changes.takeRecords();
    changes.disconnect();
    expect(records.map((r) => r.type)).toEqual(["childList"]);
    expect((records[0].addedNodes[0] as HTMLElement).dataset.coversNativeChrome).toBe("true");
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
