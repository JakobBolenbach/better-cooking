// Measures what covers the edges of the plugin view and sets --rz-oben / --rz-unten / --rz-tastatur / --rz-links /
// --rz-rechts on it. Runs in Obsidian (src/view.ts) and in the browser preview (dev/preview.tsx) with the same code.
// Logic: src/bottomInset.ts.
import {
  BAR_SELECTOR,
  bottomClearance,
  COVERING_ATTR,
  NATIVE_CHROME_CLASS,
  NATIVE_TOOLBAR_VAR,
  nativeToolbarBox,
  safeOverlap,
  topClearance,
  type Box,
  type Visual,
} from "./bottomInset";
import { cssPx, setCssVar } from "./cssProps";

export interface Safe {
  top?: number;
  bottom: number;
  left: number;
  right: number;
}

export interface InsetOverrides {
  /** Safe areas in px (the preview simulates them; `env()` cannot be faked). */
  safe?: Safe;
  /** Visual viewport (the preview simulates the keyboard). */
  visual?: Visual;
}

// The safe areas only change with the orientation, so they are read once per view and again after `resetSafe`.
const cache = new WeakMap<HTMLElement, { probe: HTMLElement; safe?: Safe }>();
/** The probe then reads Obsidian's --safe-area-inset-* instead of env() (src/plugin.css): only while covering (#730). */
const OBSIDIAN_CLASS = "rz-sicher-obsidian";

/** Forget the cached safe areas (window resized, orientation changed). */
export function resetSafe(el: HTMLElement): void {
  const c = cache.get(el);
  if (c) c.safe = undefined;
}

/** The safe areas in px (env(safe-area-inset-*); --safe-area-inset-* of Obsidian while covering), read through a hidden
 *  element that stays next to the view (not inside it, where the UI render would remove it). */
function readSafe(el: HTMLElement): Safe {
  let c = cache.get(el);
  if (!c) {
    c = { probe: (el.parentElement ?? el.ownerDocument.body).createDiv({ cls: "rz-sicher-probe" }) };
    cache.set(el, c);
  }
  // A native sheet sets --safe-area-inset-top to 0 for itself (body.is-native-sheet): env() then.
  const sheet = el.ownerDocument.body.classList.contains("is-native-sheet");
  const obsidians = el.hasAttribute(COVERING_ATTR) && !sheet;
  if (c.probe.classList.contains(OBSIDIAN_CLASS) !== obsidians) {
    c.probe.classList.toggle(OBSIDIAN_CLASS, obsidians);
    c.safe = undefined;
  }
  if (c.safe) return c.safe;
  if (!c.probe.isConnected) (el.parentElement ?? el.ownerDocument.body).appendChild(c.probe);
  const style = (el.ownerDocument.defaultView ?? window).getComputedStyle(c.probe);
  c.safe = {
    top: cssPx(style.paddingTop),
    bottom: cssPx(style.paddingBottom),
    left: cssPx(style.paddingLeft),
    right: cssPx(style.paddingRight),
  };
  return c.safe;
}

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.height <= 0 || r.width <= 0) return false;
  return el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true, opacityProperty: true }) : true;
}

/** The bars over the bottom of the window: the visible HTML bars, and the native one that only a variable tells of. */
function bottomBars(doc: Document, win: Window): Box[] {
  const bars: Box[] = Array.from(doc.querySelectorAll<HTMLElement>(BAR_SELECTOR))
    .filter(visible)
    .map((b) => b.getBoundingClientRect());
  if (doc.body.classList.contains(NATIVE_CHROME_CLASS)) {
    const value = win.getComputedStyle(doc.body).getPropertyValue(NATIVE_TOOLBAR_VAR);
    bars.push(nativeToolbarBox(value, { width: win.innerWidth, height: win.innerHeight }));
  }
  return bars;
}

/** Measures in the document of `el` (popout windows have their own) and sets the CSS variables. */
export function applyInsets(el: HTMLElement, over: InsetOverrides = {}): void {
  const doc = el.ownerDocument;
  const win = doc.defaultView ?? window;
  const bars = bottomBars(doc, win);
  const vv = win.visualViewport;
  const visual = over.visual ?? (vv ? { top: vv.offsetTop, height: vv.height, scale: vv.scale } : undefined);
  const safe = over.safe ?? readSafe(el);
  const view = el.getBoundingClientRect();
  const covering = el.hasAttribute(COVERING_ATTR);
  const c = bottomClearance({ view, bars, viewportHeight: win.innerHeight, safe: safe.bottom, visual, covering });
  setCssVar(el, "--rz-oben", `${topClearance(view, safe.top ?? 0, covering)}px`);
  setCssVar(el, "--rz-unten", `${c.unten}px`);
  setCssVar(el, "--rz-tastatur", `${c.tastatur}px`);
  // Landscape: notch and rounded corners at the sides, unless Obsidian already moved the view away from them.
  setCssVar(el, "--rz-links", `${safeOverlap(view.left, safe.left)}px`);
  setCssVar(el, "--rz-rechts", `${safeOverlap(win.innerWidth - view.right, safe.right)}px`);
}
