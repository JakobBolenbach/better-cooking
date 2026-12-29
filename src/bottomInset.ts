// What of the plugin view is covered at its edges: bars of Obsidian, safe areas and keyboard. Pure functions, tested in
// tests/bottomInset.test.ts and tests/coveredClearance.test.ts.

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Pixels the view has to keep free at its bottom edge: the largest overlap of any bar with the view, plus a small
 * gap. Bars that sit beside the view or above/below it (a status bar under a sidebar) count as 0.
 * Used for the floating bar of Obsidian mobile and the status bar on desktop (bottom right, fixed).
 */
export function bottomInset(view: Box, bars: Box[], gap = 8): number {
  let inset = 0;
  for (const b of bars) {
    const height = b.bottom - b.top;
    const overlaps = b.left < view.right && b.right > view.left && b.top < view.bottom && b.bottom > view.top;
    if (height > 0 && overlaps) inset = Math.max(inset, view.bottom - b.top);
  }
  return inset > 0 ? Math.round(Math.max(0, inset) + gap) : 0;
}

/** Bars of Obsidian that can lie over the bottom of a view: the navigation bar of Obsidian mobile (floating, seen on
 *  an iPhone) and the status bar on desktop. Only visible bars that overlap the view count (src/insets.ts). */
export const BAR_SELECTOR = ".mobile-navbar, .status-bar";

/*
 * Obsidian mobile 1.16, "Native interface" (on by default): the header buttons and the bottom bar are native views above
 * the WebView, and the HTML navigation bar is hidden, so there is nothing to measure. Obsidian reports the height the
 * bar takes, in px from the bottom edge of the screen, in a CSS variable on the body. The class and the variable are
 * internal and undocumented; without the class nothing changes, and without a readable value the fallback that
 * Obsidian's own stylesheet uses counts. A reported 0 counts as 0. Hiding the bar changes neither class nor variable
 * (read in 1.16.2).
 */
export const NATIVE_CHROME_CLASS = "has-native-chrome";
/** Set on a layer and its view while that layer hides the native views (src/nativeCover.ts, #730). An attribute,
 *  because a render may write the class of a layer anew. */
export const COVERING_ATTR = "data-rz-covering";
/**
 * Whether the running Obsidian is one whose code was read for data-covers-native-chrome: 1.16.2 and its patches. Only
 * then does the view take the room of the hidden views (#730); a version that may no longer read the attribute keeps
 * the clearances, so our controls never end up under buttons that stayed. `atLeast`: Obsidian's requireApiVersion.
 */
export function roomChecked(atLeast: (version: string) => boolean): boolean {
  return atLeast("1.16.2") && !atLeast("1.17.0");
}

export const NATIVE_TOOLBAR_VAR = "--native-toolbar-clearance";
const NATIVE_TOOLBAR_FALLBACK = 76;

/** The native bottom bar as a bar of `bottomInset`, from the computed value of the variable and the screen size. */
export function nativeToolbarBox(value: string, screen: { width: number; height: number }): Box {
  // A missing or unreadable value (calc() and env() are not worked out) takes the fallback; a plain zero needs no unit.
  const px = /^\s*(\d+(\.\d+)?px|0)\s*$/.test(value) ? parseFloat(value) : NATIVE_TOOLBAR_FALLBACK;
  return { left: 0, right: screen.width, top: screen.height - px, bottom: screen.height };
}

/** The visual viewport (what is not covered by the on-screen keyboard), in the coordinates of the layout viewport. */
export interface Visual {
  top: number;
  height: number;
  scale?: number;
}

/** Smallest height of the viewport that has to be covered to call it an on-screen keyboard (browser bars stay below). */
const KEYBOARD_MIN = 100;

/**
 * Pixels of the view's bottom edge that the on-screen keyboard covers. The keyboard is open when the visual viewport
 * ends at least 100 px above the bottom of the layout viewport (not zoomed in); how much of the view it covers has no
 * threshold, a view that ends above the screen edge is covered less.
 */
export function keyboardOverlap(view: Box, visual: Visual, viewportHeight: number): number {
  if ((visual.scale ?? 1) > 1.01) return 0;
  const visibleBottom = visual.top + visual.height;
  if (viewportHeight - visibleBottom < KEYBOARD_MIN) return 0;
  return Math.max(0, Math.round(view.bottom - visibleBottom));
}

/** Part of a safe area (home indicator, notch) that lies inside the view; 0 if the view ends before it.
 *  `distance` is the gap between the view's edge and the screen edge. */
export function safeOverlap(distance: number, safe: number): number {
  return Math.round(Math.max(0, safe - Math.max(0, distance)));
}

export interface Clearance {
  /** `--rz-unten`: space to keep free for bars and the home indicator. */
  unten: number;
  /** `--rz-tastatur`: space the on-screen keyboard covers; the bars lie under it then. */
  tastatur: number;
}

/**
 * What to keep free at the bottom of the view. Bars and the safe area overlap each other (a bar usually reaches to the
 * screen edge and includes the home indicator), so the larger one counts, not the sum. With the keyboard open the
 * keyboard covers both and counts alone.
 */
export function bottomClearance(a: {
  view: Box;
  bars: Box[];
  viewportHeight: number;
  safe: number;
  visual?: Visual;
  /** The native views are hidden over the view (#730): no bar takes room, only the safe area. */
  covering?: boolean;
}): Clearance {
  const tastatur = a.visual ? keyboardOverlap(a.view, a.visual, a.viewportHeight) : 0;
  if (tastatur > 0) return { unten: 0, tastatur };
  const bar = a.covering ? 0 : bottomInset(a.view, a.bars);
  return { unten: Math.max(bar, safeOverlap(a.viewportHeight - a.view.bottom, a.safe)), tastatur: 0 };
}

/**
 * `--rz-oben`: the safe area (notch) inside the view while the native views are hidden over it, where the view takes
 * the room of Obsidian's header and reaches the top of the screen (#730). Otherwise the header lies above the view.
 */
export function topClearance(view: Box, safe: number, covering: boolean): number {
  return covering ? safeOverlap(view.top, safe) : 0;
}

/**
 * How far to scroll an area so that a focused field is fully visible in it (with a small margin); 0 if it already is.
 * Fields taller than the area are aligned at their top.
 */
export function scrollDelta(field: { top: number; bottom: number }, area: { top: number; bottom: number }, margin = 8) {
  if (field.top < area.top + margin) return Math.round(field.top - area.top - margin);
  if (field.bottom > area.bottom - margin) {
    return Math.round(Math.min(field.bottom - area.bottom + margin, field.top - area.top - margin));
  }
  return 0;
}
