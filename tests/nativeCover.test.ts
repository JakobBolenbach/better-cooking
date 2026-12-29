// @vitest-environment jsdom
// Obsidian's native buttons over cooking mode and the full-screen card (#714): the marker on the body.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { installDomPolyfill } from "../dev/domPolyfill";
import { COVERING_ATTR } from "../src/bottomInset";
import {
  allowNativeRoom,
  coverWhileShown,
  drawerOverNote,
  mayCover,
  onScreen,
  shownAtOpen,
  removeNativeChromeCovers,
} from "../src/nativeCover";
import { CardScreen } from "../src/ui/cardScreen";
import { CookingMode } from "../src/ui/cookingMode";
import type { Card } from "../src/cardsNote";
import type { CardsApi } from "../src/ui/cardsUi";
import type { RecipeView } from "../src/types";
import { FakeObserver, observers } from "./fakeObserver";

/** What Obsidian looks at: direct children of the body with a non-empty data-covers-native-chrome. */
const covers = () => Array.from(document.body.children).filter((el) => (el as HTMLElement).dataset.coversNativeChrome);

beforeAll(() => {
  installDomPolyfill();
});
beforeEach(() => {
  observers.length = 0;
  allowNativeRoom(true);
  document.body.classList.add("has-native-chrome"); // Obsidian's own class while the native interface shows
  vi.stubGlobal("IntersectionObserver", FakeObserver);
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
  it("needs a layer on screen, the native interface and no drawer open", () => {
    expect(mayCover({ shown: true, native: true, drawerOpen: false })).toBe(true);
    expect(mayCover({ shown: false, native: true, drawerOpen: false })).toBe(false);
    expect(mayCover({ shown: true, native: false, drawerOpen: false })).toBe(false);
    expect(mayCover({ shown: true, native: true, drawerOpen: true })).toBe(false);
  });
});

describe("shownAtOpen", () => {
  const screen = { width: 390, height: 844 };
  const full = { left: 0, right: 390, top: 0, bottom: 844 };
  it("counts a rendered layer of which at least half lies in the window", () => {
    expect(shownAtOpen(full, screen, true)).toBe(true);
    expect(shownAtOpen({ ...full, top: 24, bottom: 868 }, screen, true)).toBe(true); // sliding in
    expect(shownAtOpen({ ...full, left: -300, right: 90 }, screen, true)).toBe(false); // beside the window
    expect(shownAtOpen(full, screen, false)).toBe(false); // hidden
    expect(shownAtOpen({ left: 0, right: 0, top: 0, bottom: 0 }, screen, true)).toBe(false);
  });
});

/** Obsidian's workspace element, which carries the classes of an open drawer. */
const workspace = () => {
  const el = document.body.appendChild(document.createElement("div"));
  el.className = "workspace";
  return el;
};
/** One of the two drawers of Obsidian mobile inside it. */
const drawer = (ws: HTMLElement, side: "primary" | "secondary") => {
  const el = ws.appendChild(document.createElement("div"));
  el.className = `workspace-drawer mod-${side}`;
  return el;
};

describe("drawerOverNote", () => {
  it.each(["primary", "secondary"] as const)("%s: open counts, docked or pinned beside the note does not", (side) => {
    const ws = workspace();
    const el = drawer(ws, side);
    expect(drawerOverNote(document)).toBe(false);
    ws.classList.add(`is-${side}-sidedock-open`);
    expect(drawerOverNote(document)).toBe(true);
    for (const beside of ["is-docking", "is-pinned"]) {
      el.classList.add(beside);
      expect(drawerOverNote(document)).toBe(false);
      el.classList.remove(beside);
    }
  });

  it("a docked drawer does not hide that the other one is open over the note", () => {
    const ws = workspace();
    drawer(ws, "primary").classList.add("is-docking");
    drawer(ws, "secondary");
    ws.classList.add("is-primary-sidedock-open", "is-secondary-sidedock-open");
    expect(drawerOverNote(document)).toBe(true);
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

  const observed = () => new Promise((done) => setTimeout(done, 0));

  it.each(["is-primary-sidedock-open", "is-secondary-sidedock-open"])(
    "%s: the marker is gone at the end of the task, although the layer has not moved",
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

  it("covers only while the native interface shows, and follows the body class", async () => {
    document.body.className = "is-phone"; // a phone with the native interface switched off
    coverWhileShown(layer());
    observers[0].show(1);
    expect(covers()).toHaveLength(0);
    document.body.classList.add("has-native-chrome");
    await observed();
    expect(covers()).toHaveLength(1);
    document.body.classList.remove("has-native-chrome");
    await observed();
    expect(covers()).toHaveLength(0);
  });

  it("covers beside a docked drawer, and follows when it stops sitting beside the note", async () => {
    const ws = workspace();
    const el = drawer(ws, "primary");
    el.classList.add("is-docking");
    ws.classList.add("is-primary-sidedock-open");
    coverWhileShown(ws.appendChild(document.createElement("div")));
    observers[0].show(1);
    expect(covers()).toHaveLength(1);
    el.classList.remove("is-docking");
    await observed();
    expect(covers()).toHaveLength(0);
  });

  /**
   * Obsidian's drawerWatcher (its observer of the drawers' classes, created at start, so before ours) posts to the
   * native views at once, and with a marker there it would close the drawer. Observers answer in the order of their
   * creation, in a browser as in jsdom: the order of the two class changes within one task does not help.
   */
  const watched = () => {
    const ws = workspace();
    const el = drawer(ws, "primary");
    const atPost: number[] = [];
    const drawerWatcher = new MutationObserver(() => atPost.push(covers().length));
    drawerWatcher.observe(el, { attributes: true, attributeFilter: ["class"] });
    coverWhileShown(ws.appendChild(document.createElement("div")));
    observers[0].show(1);
    const openClass = () => ws.classList.add("is-primary-sidedock-open");
    const drawerClass = () => el.classList.add("is-anything");
    return { atPost, openClass, drawerClass };
  };

  it.each([
    ["workspace first", false],
    ["drawer first", true],
  ])("both classes in one task, %s: the drawer watcher still sees the marker", async (_, drawerFirst) => {
    const { atPost, openClass, drawerClass } = watched();
    const changes = [openClass, drawerClass];
    for (const change of drawerFirst ? changes.reverse() : changes) change();
    await observed();
    expect(atPost).toEqual([1]);
    expect(covers()).toHaveLength(0);
  });

  it("the workspace class alone, as the drawer's open() sets it: the marker is gone before any later change", async () => {
    const { atPost, openClass, drawerClass } = watched();
    openClass();
    await observed();
    drawerClass();
    await observed();
    expect(atPost).toEqual([0]);
  });

  it("the marker has its attribute when an observer of the body's child list hears of it", async () => {
    // Obsidian does not watch this attribute; it is enough that it is set in the task that inserts the marker.
    const heard: (string | undefined)[] = [];
    const children = new MutationObserver((records) => {
      for (const r of records) heard.push((r.addedNodes[0] as HTMLElement).dataset.coversNativeChrome);
    });
    coverWhileShown(layer());
    children.observe(document.body, { childList: true });
    observers[0].show(1);
    await observed();
    children.disconnect();
    expect(heard).toEqual(["true"]);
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

  it.each(cases)("%s: covers from the first frame, before any report of the observer", async (_, node) => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      right: 390,
      top: 0,
      bottom: 844,
    } as DOMRect);
    const root = document.body.appendChild(document.createElement("div"));
    root.className = "rz-root";
    render(node(), root); // no act(): what is there when the commit ends, before effects of after the paint
    expect(covers()).toHaveLength(1);
    expect(root.hasAttribute(COVERING_ATTR)).toBe(true);
    await act(() => render(null, root));
    expect(covers()).toHaveLength(0);
    vi.restoreAllMocks();
  });

  it.each(cases)("%s: marker while open, gone after unmounting", async (_, node) => {
    const root = document.body.appendChild(document.createElement("div"));
    root.className = "rz-root";
    await act(() => render(node(), root));
    expect(observers).toHaveLength(1);
    expect(observers[0].target).toBe(root.firstElementChild);
    observers[0].show(1);
    expect(covers()).toHaveLength(1);
    expect(document.querySelectorAll(`[${COVERING_ATTR}]`)).toHaveLength(2); // the layer and the view
    await act(() => render(null, root));
    expect(covers()).toHaveLength(0);
    expect(document.querySelectorAll(`[${COVERING_ATTR}]`)).toHaveLength(0);
  });
});
