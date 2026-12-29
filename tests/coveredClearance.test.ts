// @vitest-environment jsdom
// While the native buttons of Obsidian mobile are hidden, the view takes their room (#730).
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomPolyfill } from "../dev/domPolyfill";
import { bottomClearance, COVERING_ATTR, roomChecked, topClearance } from "../src/bottomInset";
import { allowNativeRoom, coverWhileShown, removeNativeChromeCovers } from "../src/nativeCover";
import { FakeObserver, observers } from "./fakeObserver";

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

  it.each([
    ["1.15.1", false],
    ["1.16.1", false],
    ["1.16.2", true],
    ["1.16.9", true],
    ["1.17.0", false],
  ])("takes the room only in an Obsidian whose code was read: %s %s", (version, expected) => {
    const at = (v: string) => version.localeCompare(v, undefined, { numeric: true }) >= 0; // as requireApiVersion
    expect(roomChecked(at)).toBe(expected);
  });
});

describe("the version lock and the pinned Obsidian of pnpm e2e", () => {
  it("reads the code of the pinned version: raising it needs a new look at app.js and a wider roomChecked", () => {
    const pinned = /OBSIDIAN_VERSION = "([\d.]+)"/.exec(readFileSync("dev/e2e/obsidian.mjs", "utf8"))?.[1];
    expect(pinned).toBeDefined();
    expect(roomChecked((v) => pinned!.localeCompare(v, undefined, { numeric: true }) >= 0)).toBe(true);
  });
});

/** What the hidden probe of src/insets.ts resolves to; jsdom works out neither env() nor var(). */
let env = { top: 0, bottom: 34 };
let obsidians = { top: 47, bottom: 34 };

describe("the mark on the layer and the view", () => {
  beforeAll(() => {
    installDomPolyfill();
  });
  beforeEach(() => {
    observers.length = 0;
    env = { top: 0, bottom: 34 };
    obsidians = { top: 47, bottom: 34 };
    allowNativeRoom(true);
    document.body.classList.add("has-native-chrome");
    document.body.style.setProperty("--native-toolbar-clearance", "84px");
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    vi.stubGlobal("innerHeight", 844);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      ...view,
      width: 390,
      height: 844,
    } as DOMRect);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      if (!el.classList.contains("rz-sicher-probe")) return real(el);
      const safe = el.classList.contains("rz-sicher-obsidian") ? obsidians : env;
      return { paddingTop: `${safe.top}px`, paddingBottom: `${safe.bottom}px` } as CSSStyleDeclaration;
    });
  });
  afterEach(() => {
    removeNativeChromeCovers();
    document.body.replaceChildren();
    document.body.className = "";
    document.body.removeAttribute("style");
    document.documentElement.removeAttribute("style");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const make = () => {
    const root = document.body.appendChild(document.createElement("div"));
    root.className = "rz-root";
    const layer = () => root.appendChild(document.createElement("div"));
    const unten = () => root.style.getPropertyValue("--rz-unten");
    const oben = () => root.style.getPropertyValue("--rz-oben");
    return { root, layer, unten, oben };
  };
  const marked = () => document.querySelectorAll(`[${COVERING_ATTR}]`).length;

  it("is there exactly while the marker on the body is", async () => {
    const { root, layer } = make();
    const el = layer();
    const stop = coverWhileShown(el);
    expect(marked()).toBe(2); // at once: the layer is on screen, no report is waited for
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

  it("stays away in an Obsidian that was not checked, although the marker is on the body", () => {
    allowNativeRoom(false);
    const { layer, unten } = make();
    coverWhileShown(layer());
    observers[0].show(1);
    expect(document.querySelector("[data-covers-native-chrome]")).not.toBeNull();
    expect(marked()).toBe(0);
    expect(unten()).toBe("");
  });

  it("stays on the view while a second layer covers, and leaves with plugin unload", () => {
    const { root, layer } = make();
    const first = layer();
    const second = layer();
    const stopFirst = coverWhileShown(first);
    coverWhileShown(second);
    observers[0].show(1);
    observers[1].show(1);
    first.remove(); // a layer that is gone from the view before its cover ends
    stopFirst();
    expect(root.hasAttribute(COVERING_ATTR)).toBe(true);
    removeNativeChromeCovers();
    expect(marked()).toBe(0);
  });

  it("measures the view again when the mark comes and goes", () => {
    const { layer, unten, oben } = make();
    const stop = coverWhileShown(layer());
    observers[0].show(1);
    expect([oben(), unten()]).toEqual(["47px", "34px"]); // Obsidian's variables, no room for the bar
    stop();
    expect([oben(), unten()]).toEqual(["0px", "92px"]);
  });

  // A moving view would be measured at a place in between, and Obsidian's buttons are back at once (#730).
  it("changes in one step while the layer is on screen: nothing moves, the top room is whole at once", () => {
    const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
    HTMLElement.prototype.animate = animate;
    const { layer, oben } = make();
    coverWhileShown(layer());
    observers[0].show(0); // another tab in front
    expect(oben()).toBe("0px");
    observers[0].show(1);
    expect(oben()).toBe("47px");
    expect(animate).not.toHaveBeenCalled();
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
  });

  it("reads the safe areas anew each time it covers, and when Obsidian writes them on the document (Android)", async () => {
    const { layer, oben } = make();
    obsidians = { top: 0, bottom: 0 }; // not written yet
    coverWhileShown(layer());
    observers[0].show(1);
    expect(oben()).toBe("0px");
    obsidians = { top: 30, bottom: 0 };
    document.documentElement.style.setProperty("--safe-area-inset-top", "30px");
    await Promise.resolve();
    expect(oben()).toBe("30px");
    observers[0].show(0);
    obsidians = { top: 40, bottom: 0 };
    observers[0].show(1);
    expect(oben()).toBe("40px");
  });

  it("keeps the safe areas of env() while a native sheet sets Obsidian's variable at the top to 0", () => {
    env = { top: 47, bottom: 34 };
    obsidians = { top: 0, bottom: 34 };
    document.body.classList.add("is-native-sheet");
    const { layer, oben } = make();
    coverWhileShown(layer());
    expect(oben()).toBe("47px");
  });

  it("watches the style of the document only where the room is taken", async () => {
    const watched = vi.spyOn(MutationObserver.prototype, "observe");
    const styles = () => watched.mock.calls.filter(([, o]) => o?.attributeFilter?.includes("style")).length;
    allowNativeRoom(false);
    coverWhileShown(make().layer());
    expect(styles()).toBe(0);
    allowNativeRoom(true);
    coverWhileShown(make().layer());
    expect(styles()).toBe(1);
  });
});
