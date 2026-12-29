// Obsidian mobile 1.16 draws its header buttons and bottom bar as native views above the page. It hides those that
// meet a direct child of body with `data-covers-native-chrome` (its image viewer and slides do this). Internal and
// undocumented (#714): if Obsidian stops reading it, the buttons show again. While the marker exists, the layer and its
// view carry COVERING_ATTR and the view takes their room (#730). The page cannot tell whether Obsidian read the marker,
// so this happens only in a checked version (allowNativeRoom).
// No Obsidian import: also used by the preview.
import { COVERING_ATTR, NATIVE_CHROME_CLASS, type Box } from "./bottomInset";
import { glide } from "./coverMotion";
import { applyInsets, resetSafe } from "./insets";

/** Obsidian reads it as `dataset.coversNativeChrome`; the value must not be empty. */
const COVER_ATTR = "data-covers-native-chrome";
const COVER_CLASS = "rz-native-cover";
/** Share of a layer that has to be visible, so that a hidden tab keeps Obsidian's buttons. */
const SHOWN = 0.5;
/**
 * The two drawers. One is open over the note when the workspace element says it is open and the drawer itself does not
 * sit beside the note (docked or pinned): what Obsidian's getOpenSidebar counts. While a cover exists, Obsidian closes
 * such a drawer that it shows as its own web view, and that drawer moves nothing in this page that an
 * IntersectionObserver would see.
 */
const SIDES = ["primary", "secondary"];
const DRAWERS = ".workspace-drawer";

const open = new Set<() => void>();

let room = false;

/** Whether a covering layer may take the room of the native views (main.ts: roomChecked). Off until said. */
export function allowNativeRoom(allowed: boolean): void {
  room = allowed;
}

export function onScreen(e: Pick<IntersectionObserverEntry, "isIntersecting" | "intersectionRatio">): boolean {
  return e.isIntersecting && e.intersectionRatio >= SHOWN;
}

/** The same answer before the first report of the observer, so that a layer is in its place from its first frame. */
export function shownAtOpen(r: Box, screen: { width: number; height: number }, rendered: boolean): boolean {
  const width = Math.min(r.right, screen.width) - Math.max(r.left, 0);
  const height = Math.min(r.bottom, screen.height) - Math.max(r.top, 0);
  const area = (r.right - r.left) * (r.bottom - r.top);
  return rendered && area > 0 && width > 0 && height > 0 && (width * height) / area >= SHOWN;
}

function shownNow(layer: HTMLElement, win: Window): boolean {
  const rendered = layer.checkVisibility?.({ checkVisibilityCSS: true }) ?? true;
  return shownAtOpen(layer.getBoundingClientRect(), { width: win.innerWidth, height: win.innerHeight }, rendered);
}

/** `native`: Obsidian shows its native interface (it sets the body class exactly then; never on an iPad, 1.16.2). */
export function mayCover(at: { shown: boolean; native: boolean; drawerOpen: boolean }): boolean {
  return at.shown && at.native && !at.drawerOpen;
}

export function drawerOverNote(doc: Document): boolean {
  return SIDES.some(
    (side) =>
      !!doc.querySelector(`.workspace.is-${side}-sidedock-open`) &&
      !doc.querySelector(`${DRAWERS}.mod-${side}.is-docking, ${DRAWERS}.mod-${side}.is-pinned`),
  );
}

function remeasure(view: HTMLElement): void {
  resetSafe(view);
  applyInsets(view);
}

/** Obsidian's Android app writes the safe areas on the document element at run time, without an event. */
function followSafeAreas(win: Window & typeof globalThis, view: HTMLElement): MutationObserver {
  const written = new win.MutationObserver(() => {
    if (view.hasAttribute(COVERING_ATTR)) remeasure(view);
  });
  written.observe(view.ownerDocument.documentElement, {
    attributes: true,
    attributeFilter: ["style"],
  });
  return written;
}

/** Says on the layer and on its view whether it covers, and measures the view anew when the view's answer changes.
 *  `later`: the layer is on screen already, so the change glides. */
function mark(layer: HTMLElement, view: HTMLElement | null, covering: boolean, later: boolean): void {
  layer.toggleAttribute(COVERING_ATTR, covering);
  if (!view) return;
  const any = covering || !!view.querySelector(`[${COVERING_ATTR}]`);
  if (view.hasAttribute(COVERING_ATTR) === any) return;
  const change = () => {
    view.toggleAttribute(COVERING_ATTR, any);
    remeasure(view);
  };
  if (later) glide(view, change);
  else change();
}

/**
 * Covers the native chrome while `layer` is on screen, the native interface shows and no drawer is open over the
 * note; returns what ends it. Obsidian
 * does not look at visibility and the layers lie inside the view, so each gets an empty marker as large as the window
 * (src/plugin.css): Obsidian hides only what the marker's rectangle meets, and only sees it arriving at or leaving
 * the body.
 */
export function coverWhileShown(layer: HTMLElement): () => void {
  const doc = layer.ownerDocument;
  const win = doc.defaultView ?? window;
  if (!win.IntersectionObserver) return () => undefined; // never cover what may be out of sight
  const view = layer.closest<HTMLElement>(".rz-root"); // now: an unmounted layer has no view any more
  let shown = false;
  let marker: HTMLElement | undefined;
  const update = (later = true) => {
    const native = doc.body.classList.contains(NATIVE_CHROME_CLASS);
    if (mayCover({ shown, native, drawerOpen: drawerOverNote(doc) })) {
      marker ??= doc.body.createDiv({ cls: COVER_CLASS, attr: { [COVER_ATTR]: "true" } });
    } else {
      marker?.remove();
      marker = undefined;
    }
    mark(layer, view, room && !!marker, later);
  };
  const seen = new win.IntersectionObserver(
    (entries) => {
      const last = entries[entries.length - 1];
      if (!last) return;
      shown = onScreen(last);
      update();
    },
    { threshold: [0, SHOWN] },
  );
  // Removes the marker at the end of the task in which Obsidian's drawer open() sets the workspace class. Obsidian's
  // own observer of the drawers' classes posts to the native views at once, and a browser runs it before this one
  // (observers answer in the order of their creation). That is harmless only because open() changes no class of the
  // drawer itself (read in 1.16.2); everything else of Obsidian looks later (debounced).
  const classes = new win.MutationObserver(() => update());
  for (const el of [doc.body, doc.querySelector(".workspace"), ...doc.querySelectorAll(DRAWERS)]) {
    if (el) classes.observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  const safeAreas = room && view ? followSafeAreas(win, view) : undefined;
  const stop = () => {
    safeAreas?.disconnect();
    seen.disconnect();
    classes.disconnect();
    shown = false;
    update(false); // the layer goes: what is under it appears in its place
    open.delete(stop);
  };
  open.add(stop);
  seen.observe(layer);
  shown = shownNow(layer, win);
  update(false);
  return stop;
}

/** Ends every cover of the native chrome (plugin unload). */
export function removeNativeChromeCovers(): void {
  for (const stop of [...open]) stop();
}
