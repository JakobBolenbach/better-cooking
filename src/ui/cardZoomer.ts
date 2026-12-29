// Measures and draws the zoom of the full screen of a card (#731): the element `.rz-kk-voll-zoom` inside `middle` is moved
// with a 2D transform (an SVG stays sharp) and cut off above the number. `middle` is marked with data-gezoomt while zoomed
// and with data-rollt while it has something to scroll. The geometry is measured once for a gesture and reused until the
// fingers are up or the wheel rests. The rules are in src/cardZoom.ts.
import { clipBottom, NO_ZOOM, type ZoomFrame, type ZoomState } from "../cardZoom";
import { localPoint, type Point } from "../gestures";

export interface Zoomer {
  zoomed: () => boolean;
  /** Whether there is something to zoom in the middle. */
  zoomable: () => boolean;
  get: () => ZoomState;
  /** null without anything to zoom. */
  frame: () => ZoomFrame | null;
  set: (z: ZoomState) => void;
  /** A position in the window, from the top left corner of the middle. */
  local: (e: { clientX: number; clientY: number }) => Point;
  /** A finger is down or the wheel turns: keep the geometry until `drop`. */
  hold: () => void;
  drop: () => void;
  /** Whether the middle has something to scroll; asked only unzoomed, a zoomed element would count. */
  overflow: () => void;
}

/** The unzoomed geometry: what `z` moved and scaled is taken back. */
function measure(middle: HTMLElement, el: Element, z: ZoomState): ZoomFrame {
  const t = el.getBoundingClientRect();
  const m = middle.getBoundingClientRect();
  const number = middle.querySelector(".rz-kk-voll-nummer")?.getBoundingClientRect();
  const width = t.width / z.scale;
  const modules = Number(el.getAttribute("data-modules"));
  const dpr = middle.ownerDocument.defaultView?.devicePixelRatio || 1;
  return {
    view: { width: m.width, height: number?.height ? Math.min(m.height, number.top - m.top) : m.height },
    content: { left: t.left - m.left - z.x, top: t.top - m.top - z.y, width, height: t.height / z.scale },
    devicePx: modules ? (width / modules) * dpr : undefined,
  };
}

function draw(el: HTMLElement | SVGElement, z: ZoomState, frame: ZoomFrame | null): void {
  const on = z.scale > 1;
  const cut = on && frame ? clipBottom(z, frame) : 0;
  el.style.transformOrigin = on ? "0 0" : "";
  el.style.transform = on ? `translate(${z.x}px, ${z.y}px) scale(${z.scale})` : "";
  el.style.clipPath = cut ? `inset(0 0 ${cut}px 0)` : "";
}

export function zoomer(root: HTMLElement, middle: HTMLElement, changed: (zoomed: boolean) => void): Zoomer {
  let z = NO_ZOOM;
  let held = false;
  let kept: ZoomFrame | null = null;
  /** Where the middle stands in the window, kept like the frame. */
  let origin: Point | null = null;
  const target = () => middle.querySelector<HTMLElement | SVGElement>(".rz-kk-voll-zoom");
  const frame = () => {
    const el = target();
    if (!el) return null;
    if (kept) return kept;
    const now = measure(middle, el, z);
    if (held) kept = now;
    return now;
  };
  return {
    zoomed: () => z.scale > 1,
    zoomable: () => !!target(),
    get: () => z,
    frame,
    set: (next) => {
      const el = target();
      const geometry = next.scale > 1 ? frame() : null;
      z = next;
      if (el) draw(el, z, geometry);
      const on = z.scale > 1;
      middle.toggleAttribute("data-gezoomt", on);
      // The reset button goes with the zoom: the focus must not fall to the body.
      if (!on && root.ownerDocument.activeElement?.classList.contains("rz-kk-voll-ganz"))
        root.querySelector<HTMLElement>(".rz-kk-voll-zu")?.focus({ preventScroll: true });
      changed(on);
    },
    local: (e) => {
      if (!held) return localPoint(middle, e);
      origin ??= localPoint(middle, { clientX: 0, clientY: 0 });
      return { x: e.clientX + origin.x, y: e.clientY + origin.y };
    },
    hold: () => void (held = true),
    drop: () => {
      held = false;
      kept = null;
      origin = null;
    },
    overflow: () => {
      if (z.scale > 1) return;
      const more = middle.scrollHeight > middle.clientHeight + 1 || middle.scrollWidth > middle.clientWidth + 1;
      middle.toggleAttribute("data-rollt", more);
    },
  };
}
