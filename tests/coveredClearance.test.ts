// @vitest-environment jsdom
// While the native buttons of Obsidian mobile are hidden, the view takes their room (#730).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomPolyfill } from "../dev/domPolyfill";
import { bottomClearance, COVERING_ATTR, topClearance } from "../src/bottomInset";
import { coverWhileShown, removeNativeChromeCovers } from "../src/nativeCover";

let observers: Fake[] = [];
class Fake {
  constructor(private report: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe() {}
  disconnect() {}
  show(ratio: number) {
    const entry = { isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry;
    this.report([entry], this as unknown as IntersectionObserver);
  }
}

const view = { left: 0, right: 390, top: 0, bottom: 844 };
const nativeBar = { left: 0, right: 390, top: 760, bottom: 844 };

describe("clearances while covering", () => {
  it("counts no bar at the bottom, only the safe area", () => {
    const at = { view, bars: [nativeBar], viewportHeight: 844, safe: 34 };
    expect(bottomClearance(at).unten).toBe(92);
    expect(bottomClearance({ ...at, covering: true }).unten).toBe(34);
  });

  it("keeps the safe area at the top only while covering and only as far as the view reaches into it", () => {
    expect(topClearance(view, 47, true)).toBe(47);
    expect(topClearance({ ...view, top: 99 }, 47, true)).toBe(0); // a header that still takes room
    expect(topClearance(view, 47, false)).toBe(0);
  });
});

describe("the mark on the layer and the view", () => {
  beforeAll(() => {
    installDomPolyfill();
  });
  beforeEach(() => {
    observers = [];
    document.body.classList.add("has-native-chrome");
    vi.stubGlobal("IntersectionObserver", Fake);
  });
  afterEach(() => {
    removeNativeChromeCovers();
    document.body.replaceChildren();
    document.body.className = "";
    vi.unstubAllGlobals();
  });

  const make = () => {
    const root = document.body.appendChild(document.createElement("div"));
    root.className = "rz-root";
    const layer = () => root.appendChild(document.createElement("div"));
    return { root, layer };
  };
  const marked = () => document.querySelectorAll(`[${COVERING_ATTR}]`).length;

  it("is there exactly while the marker on the body is", async () => {
    const { root, layer } = make();
    const el = layer();
    const stop = coverWhileShown(el);
    expect(marked()).toBe(0);
    observers[0].show(1);
    expect(el.hasAttribute(COVERING_ATTR)).toBe(true);
    expect(root.hasAttribute(COVERING_ATTR)).toBe(true);
    observers[0].show(0); // another tab in front
    expect(marked()).toBe(0);
    observers[0].show(1);
    document.body.classList.remove("has-native-chrome");
    await Promise.resolve();
    expect(marked()).toBe(0);
    document.body.classList.add("has-native-chrome");
    await Promise.resolve();
    expect(marked()).toBe(2);
    stop();
    expect(marked()).toBe(0);
  });

  it("stays on the view while a second layer covers, and leaves with plugin unload", () => {
    const { root, layer } = make();
    const first = layer();
    const second = layer();
    const stopFirst = coverWhileShown(first);
    coverWhileShown(second);
    observers[0].show(1);
    observers[1].show(1);
    first.remove(); // Preact removes the node before the effect ends
    stopFirst();
    expect(root.hasAttribute(COVERING_ATTR)).toBe(true);
    removeNativeChromeCovers();
    expect(marked()).toBe(0);
  });

  it("measures the view again when the mark comes and goes", () => {
    const { root, layer } = make();
    const stop = coverWhileShown(layer());
    observers[0].show(1);
    expect(root.style.getPropertyValue("--rz-unten")).toBe("0px");
    stop();
    expect(root.style.getPropertyValue("--rz-unten")).not.toBe("");
  });
});
