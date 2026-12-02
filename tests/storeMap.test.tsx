// @vitest-environment jsdom
// The stores map (#320): nothing is loaded before the tap on "Show map", the tiles come with the plugin's User-Agent, a pin and a checkbox of the
// list toggle the same stop, the attribution is always there, untrusted names stay text, a blocked answer is reported, leaving the page revokes
// the pictures. jsdom has no layout, so the box gets a size by a stand-in for `getBoundingClientRect`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { setLanguage } from "../src/i18n";
import { createTileStore, type TileFetch } from "../src/tileLoader";
import { StoreMapGate, firstView, type MapStop, type StoreMapProps } from "../src/ui/storeMap";

const koeln = { lat: 50.9375, lng: 6.9603 };
const stops: MapStop[] = [
  {
    id: "a",
    chain: "Aldi Nord",
    name: "Aldi Nord Beispielweg",
    address: "Beispielweg 1, 50667 Köln",
    lat: 50.95,
    lng: 6.95,
    used: true,
  },
  { id: "b", chain: "Lidl", name: "Lidl Testallee", lat: 50.92, lng: 6.99, used: false },
];
let root: HTMLElement;
let boxSize = { w: 390, h: 300 };
let resized: (() => void) | null = null;
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const inAct = (fn: () => unknown): void =>
  void act(() => {
    fn();
  });

beforeEach(() => {
  setLanguage("en");
  boxSize = { w: 390, h: 300 };
  resized = null;
  root = document.createElement("div");
  document.body.append(root);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: () => void) {
        resized = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const box = this.classList.contains("rz-map");
    return {
      left: 0,
      top: 0,
      right: box ? boxSize.w : 0,
      bottom: box ? boxSize.h : 0,
      width: box ? boxSize.w : 0,
      height: box ? boxSize.h : 0,
      x: 0,
      y: 0,
      toJSON() {},
    };
  };
});
afterEach(() => {
  inAct(() => render(null, root));
  root.remove();
  vi.unstubAllGlobals();
});

const png = {
  status: 200,
  headers: { "content-type": "image/png", "cache-control": "max-age=3600" },
  body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).buffer,
};
function setup(over: Partial<StoreMapProps> & { startOpen?: boolean } = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchTile: TileFetch = (url, headers) => {
    calls.push({ url, headers });
    return Promise.resolve(png);
  };
  const onToggle = vi.fn();
  const props = {
    home: koeln,
    radiusKm: 15,
    stops,
    route: ["a"],
    onToggle,
    version: "1.2.3",
    fetchTile,
    store: createTileStore(),
    ...over,
  };
  inAct(() => render(h(StoreMapGate, props), root));
  return { calls, onToggle };
}
const q = (s: string) => root.querySelector<HTMLElement>(s);

describe("the gate", () => {
  it("loads nothing before the tap, shows the button, the hint and the list", async () => {
    const { calls } = setup();
    await tick();
    expect(calls).toHaveLength(0);
    expect(q(".rz-map")).toBeNull();
    expect(q("[data-map-show]")?.textContent).toBe("Show map");
    expect(root.textContent).toContain("tile.openstreetmap.org");
    expect(root.querySelectorAll(".rz-map-liste li")).toHaveLength(2);
  });
  it("loads only the tiles of the view after the tap, at most 3 at once, with the plugin's User-Agent only", async () => {
    const { calls } = setup();
    inAct(() => q("[data-map-show]")!.click());
    await tick();
    expect(q(".rz-map")).not.toBeNull();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.length).toBeLessThanOrEqual(3 + 12);
    for (const c of calls) {
      expect(c.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
      expect(c.headers).toEqual({
        "User-Agent": "BetterCooking/1.2.3 (Obsidian plugin; +https://github.com/JakobBolenbach/better-cooking)",
      });
    }
    expect(q(".rz-map-kacheln img")).not.toBeNull();
  });
});

describe("the open map", () => {
  it("always shows the attribution as a link to the copyright page", async () => {
    setup({ startOpen: true });
    await tick();
    const a = q(".rz-map-quelle") as HTMLAnchorElement;
    expect(a.textContent).toBe("© OpenStreetMap");
    expect(a.href).toBe("https://www.openstreetmap.org/copyright");
    expect(a.rel).toContain("noopener");
  });
  it("draws home, the radius, the route and a pin per stop with the used one marked", async () => {
    setup({ startOpen: true });
    await tick();
    expect(q(".rz-map-home")).not.toBeNull();
    expect(q(".rz-map-radius")).not.toBeNull();
    expect(q(".rz-map-route")).not.toBeNull();
    const pins = [...root.querySelectorAll<SVGGElement>(".rz-map-pin")];
    expect(pins.map((p) => p.dataset.stop)).toEqual(["a", "b"]);
    expect(pins[0].getAttribute("aria-pressed")).toBe("true");
    expect(pins[1].getAttribute("aria-pressed")).toBe("false");
    expect(pins[0].textContent).toContain("AN");
    expect(pins[0].querySelector(".rz-map-pin-nr")?.textContent).toBe("1");
    expect(pins[1].querySelector(".rz-map-pin-nr")).toBeNull();
    expect(pins[0].getAttribute("tabindex")).toBe("0");
  });
  it("a tap or Enter on a pin and the checkbox of the list toggle the same stop", async () => {
    const { onToggle } = setup({ startOpen: true });
    await tick();
    inAct(() =>
      root.querySelector<SVGGElement>('[data-stop="b"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(onToggle).toHaveBeenLastCalledWith("b");
    inAct(() => {
      root
        .querySelector('[data-stop="a"]')!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onToggle).toHaveBeenLastCalledWith("a");
    inAct(() => root.querySelectorAll<HTMLInputElement>(".rz-map-liste input")[1].click());
    expect(onToggle).toHaveBeenLastCalledWith("b");
    expect(onToggle).toHaveBeenCalledTimes(3);
  });
  it("shows untrusted names and addresses as text, never as HTML", async () => {
    const evil: MapStop = {
      id: "x",
      chain: "Penny",
      name: '<img src=x onerror="window.pwned=1">',
      address: "<b>1</b>",
      lat: 50.93,
      lng: 6.97,
      used: false,
    };
    setup({ startOpen: true, stops: [evil] });
    await tick();
    expect(root.querySelector(".rz-map-liste b")).toBeNull();
    expect(root.querySelectorAll("img").length).toBe(root.querySelectorAll(".rz-map-kacheln img").length);
    expect(root.querySelector(".rz-map-name")?.textContent).toBe('<img src=x onerror="window.pwned=1">');
  });
  it("says so when the tile server blocks the plugin, and shows no blocked picture", async () => {
    const fetchTile: TileFetch = () =>
      Promise.resolve({ ...png, headers: { "x-blocked": "Access denied", "content-type": "image/png" } });
    setup({ startOpen: true, fetchTile });
    await tick();
    await tick();
    expect(q(".rz-map-hinweis")?.textContent).toContain("not serving tiles");
    expect(root.querySelectorAll(".rz-map-kacheln img")).toHaveLength(0);
  });
  it("zooms with the buttons within 5..18", async () => {
    setup({ startOpen: true });
    await tick();
    const z0 = Number(q(".rz-map")!.dataset.zoom);
    inAct(() => root.querySelectorAll<HTMLButtonElement>(".rz-map-zoom-knopf")[0].click());
    expect(Number(q(".rz-map")!.dataset.zoom)).toBe(z0 + 1);
    for (let i = 0; i < 20; i++) inAct(() => root.querySelectorAll<HTMLButtonElement>(".rz-map-zoom-knopf")[1].click());
    expect(Number(q(".rz-map")!.dataset.zoom)).toBe(5);
  });
  it("fits the first view again when the box changes its size, until the user has moved the map", async () => {
    setup({ startOpen: true });
    await tick();
    const pin = () => q(".rz-map-pin")?.getAttribute("transform");
    const before = pin();
    const z0 = Number(q(".rz-map")!.dataset.zoom);
    boxSize = { w: 1400, h: 900 };
    inAct(() => resized!());
    await tick();
    const wide = pin();
    expect(wide).not.toBe(before);
    expect(Number(q(".rz-map")!.dataset.zoom)).toBeGreaterThan(z0); // the larger box fits the radius at a higher zoom
    inAct(() => root.querySelectorAll<HTMLButtonElement>(".rz-map-zoom-knopf")[0].click()); // the user zooms
    const zoomed = pin();
    const z = q(".rz-map")!.dataset.zoom;
    boxSize = { w: 390, h: 300 };
    inAct(() => resized!());
    await tick();
    expect(q(".rz-map")!.dataset.zoom).toBe(z); // theirs now: not refitted
    expect(pin()).not.toBe(zoomed); // only the centre stays, the box is narrower
  });
  it("shows the tiles as data: pictures (Obsidian's startup snapshot blocks blob: ones) and makes no blob address", async () => {
    const make = vi.fn(() => "blob:never");
    URL.createObjectURL = make;
    setup({ startOpen: true });
    await tick();
    const srcs = [...root.querySelectorAll<HTMLImageElement>(".rz-map-kacheln img")].map((i) => i.getAttribute("src"));
    expect(srcs.length).toBeGreaterThan(0);
    expect(srcs.every((u) => u?.startsWith("data:image/png;base64,"))).toBe(true);
    inAct(() => render(null, root));
    expect(make).not.toHaveBeenCalled();
  });
});

describe("firstView", () => {
  it("fits home, the 15 km circle and the stops; null for nothing", () => {
    const v = firstView({ home: koeln, radiusKm: 15, stops }, { w: 390, h: 300 });
    expect(v?.zoom).toBeGreaterThanOrEqual(9);
    expect(v?.zoom).toBeLessThanOrEqual(11);
    expect(firstView({ stops: [] }, { w: 390, h: 300 })).toBeNull();
  });
});

describe("gestures", () => {
  // jsdom has no pointer capture; the code ignores the missing functions.
  const pointer = (el: Element, type: string, id: number, x: number, y: number) =>
    el.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }), {
        pointerId: id,
        pointerType: "touch",
      }),
    );
  const pinX = () => Number(/translate\(([\d.-]+)/.exec(q('[data-stop="a"]')!.getAttribute("transform")!)![1]);

  it("a drag moves the pins with the finger, a plain tap does not", async () => {
    setup({ startOpen: true });
    await tick();
    const map = q(".rz-map")!;
    const x0 = pinX();
    inAct(() => {
      pointer(map, "pointerdown", 1, 100, 100);
      pointer(map, "pointermove", 1, 102, 101); // under the threshold
      pointer(map, "pointerup", 1, 102, 101);
    });
    expect(pinX()).toBe(x0);
    inAct(() => {
      pointer(map, "pointerdown", 1, 100, 100);
      pointer(map, "pointermove", 1, 130, 100);
      pointer(map, "pointerup", 1, 130, 100);
    });
    expect(pinX()).toBeCloseTo(x0 + 30, 1);
  });
  it("two fingers moving apart zoom in and snap to a whole level on release", async () => {
    setup({ startOpen: true });
    await tick();
    const map = q(".rz-map")!;
    const z0 = Number(map.dataset.zoom);
    inAct(() => {
      pointer(map, "pointerdown", 1, 150, 150);
      pointer(map, "pointerdown", 2, 250, 150);
      pointer(map, "pointermove", 2, 350, 150); // distance 100 -> 200: one level
      pointer(map, "pointerup", 2, 350, 150);
      pointer(map, "pointerup", 1, 150, 150);
    });
    expect(Number(map.dataset.zoom)).toBe(z0 + 1);
  });
  it("the wheel zooms one level per notch without scrolling the page", async () => {
    setup({ startOpen: true });
    await tick();
    const map = q(".rz-map")!;
    const z0 = Number(map.dataset.zoom);
    const e = new WheelEvent("wheel", { deltaY: -100, clientX: 200, clientY: 150, bubbles: true, cancelable: true });
    inAct(() => void map.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    expect(Number(map.dataset.zoom)).toBe(z0 + 1);
  });
  it("touch events stop at the map, so that Obsidian's sidebar swipe does not start", async () => {
    setup({ startOpen: true });
    await tick();
    const map = q(".rz-map")!;
    const seen = vi.fn();
    root.addEventListener("touchstart", seen);
    root.addEventListener("touchmove", seen);
    const move = new Event("touchmove", { bubbles: true, cancelable: true });
    map.dispatchEvent(new Event("touchstart", { bubbles: true, cancelable: true }));
    map.dispatchEvent(move);
    expect(seen).not.toHaveBeenCalled();
    expect(move.defaultPrevented).toBe(true);
  });
  it("the buttons keep their clicks: a press on them does not start a drag", async () => {
    setup({ startOpen: true });
    await tick();
    const x0 = pinX();
    const knopf = q(".rz-map-zoom-knopf")!;
    inAct(() => {
      pointer(knopf, "pointerdown", 1, 20, 20);
      pointer(knopf, "pointermove", 1, 80, 20);
      pointer(knopf, "pointerup", 1, 80, 20);
    });
    expect(pinX()).toBe(x0);
  });
  it("keeps the tiles for the next time the map is shown (same store)", async () => {
    const store = createTileStore();
    const first = setup({ startOpen: true, store });
    await tick();
    expect(first.calls.length).toBeGreaterThan(0);
    inAct(() => render(null, root));
    const second = setup({ startOpen: true, store });
    await tick();
    expect(second.calls).toHaveLength(0);
    expect(root.querySelectorAll(".rz-map-kacheln img").length).toBeGreaterThan(0);
  });
  it("shows a note instead of an empty grey box when no position is known", async () => {
    setup({ startOpen: true, home: undefined, stops: stops.map((s) => ({ ...s, lat: NaN, lng: NaN })) });
    await tick();
    expect(q(".rz-map-leer")?.textContent).toContain("no known position");
    expect(root.querySelectorAll(".rz-map-liste li")).toHaveLength(2);
  });
});

describe("data that arrives after the map was opened", () => {
  it("gets a view and loads tiles when home and the stops come later", async () => {
    const calls: string[] = [];
    const fetchTile: TileFetch = (url) => {
      calls.push(url);
      return Promise.resolve(png);
    };
    const base = {
      route: [],
      onToggle: () => {},
      version: "1.2.3",
      fetchTile,
      store: createTileStore(),
      startOpen: true,
    };
    inAct(() => render(h(StoreMapGate, { ...base, stops: [] }), root));
    await tick();
    expect(q(".rz-map-leer")).not.toBeNull();
    expect(calls).toHaveLength(0);
    inAct(() => render(h(StoreMapGate, { ...base, stops, home: koeln, radiusKm: 15 }), root));
    await tick();
    expect(q(".rz-map-leer")).toBeNull();
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe("the numbers", () => {
  it("are the same on the map and in the list when the route names a stop that is not there", async () => {
    setup({
      startOpen: true,
      route: ["gone", "a", "c"],
      stops: [...stops, { id: "c", chain: "Rewe", name: "Rewe Mustergasse", lat: 50.93, lng: 6.94, used: true }],
    });
    await tick();
    const onMap = [...root.querySelectorAll(".rz-map-pin-nr text")].map((e) => e.textContent);
    const inList = [...root.querySelectorAll(".rz-map-nr")].map((e) => e.textContent);
    expect(onMap).toEqual(["1", "2"]);
    expect(inList).toEqual(["Stop 1", "Stop 2"]);
  });
  it("leave out a stop without coordinates: no NaN in the drawing, the list still has it", async () => {
    setup({
      startOpen: true,
      stops: [...stops, { id: "n", chain: "Rewe", name: "Rewe ohne Ort", lat: NaN, lng: NaN, used: true }],
      route: ["a", "n"],
    });
    await tick();
    expect(root.querySelector(".rz-map-svg")?.outerHTML).not.toContain("NaN");
    expect(root.querySelectorAll(".rz-map-liste li")).toHaveLength(3);
    expect(root.querySelectorAll(".rz-map-pin")).toHaveLength(2);
  });
});
