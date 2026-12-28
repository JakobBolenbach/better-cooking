// Obsidian mobile 1.16 draws its header buttons and bottom bar as native views above the page. It hides those that
// meet a direct child of body with `data-covers-native-chrome` (its image viewer and slides do this). Internal and
// undocumented (#714): if it goes away, the buttons show again and the clearances of src/insets.ts still apply.
// No Obsidian import: also used by the preview.

/** Obsidian reads it as `dataset.coversNativeChrome`; the value must not be empty. */
const COVER_ATTR = "data-covers-native-chrome";
const COVER_CLASS = "rz-native-cover";
/** Share of a layer that has to be visible, so that a hidden tab keeps Obsidian's buttons. */
const SHOWN = 0.5;
/**
 * A drawer open over the note, by the classes Obsidian reads itself. While a cover exists, Obsidian closes a drawer
 * it shows as its own web view, and such a drawer moves nothing in this page that an IntersectionObserver would see.
 */
const DRAWER_OPEN = ".workspace.is-primary-sidedock-open, .workspace.is-secondary-sidedock-open";

const open = new Set<() => void>();

export function onScreen(e: Pick<IntersectionObserverEntry, "isIntersecting" | "intersectionRatio">): boolean {
  return e.isIntersecting && e.intersectionRatio >= SHOWN;
}

/** Only a phone has both the native views and drawers over the note; an iPad has no native interface (1.16.2). */
export function mayCover(at: { shown: boolean; phone: boolean; drawerOpen: boolean }): boolean {
  return at.shown && at.phone && !at.drawerOpen;
}

/**
 * Covers the native chrome while `layer` is on screen of a phone with no drawer open; returns what ends it. Obsidian
 * does not look at visibility and the layers lie inside the view, so each gets an empty marker as large as the window
 * (src/plugin.css): Obsidian hides only what the marker's rectangle meets, and only sees it arriving at or leaving
 * the body.
 */
export function coverWhileShown(layer: HTMLElement): () => void {
  const doc = layer.ownerDocument;
  const win = doc.defaultView ?? window;
  if (!win.IntersectionObserver) return () => undefined; // never cover what may be out of sight
  let shown = false;
  let marker: HTMLElement | undefined;
  const update = () => {
    const phone = doc.body.classList.contains("is-phone");
    if (mayCover({ shown, phone, drawerOpen: !!doc.querySelector(DRAWER_OPEN) })) {
      marker ??= doc.body.createDiv({ cls: COVER_CLASS, attr: { [COVER_ATTR]: "true" } });
    } else {
      marker?.remove();
      marker = undefined;
    }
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
  // A MutationObserver answers before Obsidian's debounced look at its native views.
  const classes = new win.MutationObserver(update);
  for (const el of [doc.body, doc.querySelector(".workspace")]) {
    if (el) classes.observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  const stop = () => {
    seen.disconnect();
    classes.disconnect();
    shown = false;
    update();
    open.delete(stop);
  };
  open.add(stop);
  seen.observe(layer);
  return stop;
}

/** Ends every cover of the native chrome (plugin unload). */
export function removeNativeChromeCovers(): void {
  for (const stop of [...open]) stop();
}
