// Obsidian mobile 1.16 draws its header buttons and bottom bar as native views above the page. It hides those that
// meet a direct child of body with `data-covers-native-chrome` (its image viewer and slides do this). Internal and
// undocumented (#714): if it goes away, the buttons show again and the clearances of src/insets.ts still apply.
// No Obsidian import: also used by the preview.

/** Obsidian reads it as `dataset.coversNativeChrome`; the value must not be empty. */
const COVER_ATTR = "data-covers-native-chrome";
const COVER_CLASS = "rz-native-cover";
/** Share of a layer that has to be visible, so that a hidden tab or an open sidebar keeps Obsidian's buttons. */
const SHOWN = 0.5;

const open = new Set<() => void>();

export function onScreen(e: Pick<IntersectionObserverEntry, "isIntersecting" | "intersectionRatio">): boolean {
  return e.isIntersecting && e.intersectionRatio >= SHOWN;
}

/**
 * Covers the native chrome while `layer` is on screen; returns what ends it. Obsidian does not look at visibility and
 * the layers lie inside the view, so each gets an empty marker as large as the window (src/plugin.css): Obsidian hides
 * only what the marker's rectangle meets, and only sees it arriving at or leaving the body.
 */
export function coverWhileShown(layer: HTMLElement): () => void {
  const doc = layer.ownerDocument;
  const Observer = (doc.defaultView ?? window).IntersectionObserver;
  if (!Observer) return () => undefined; // never cover what may be out of sight
  let marker: HTMLElement | undefined;
  const set = (on: boolean) => {
    if (on) marker ??= doc.body.createDiv({ cls: COVER_CLASS, attr: { [COVER_ATTR]: "true" } });
    else {
      marker?.remove();
      marker = undefined;
    }
  };
  const observer = new Observer(
    (entries) => {
      const last = entries[entries.length - 1];
      if (last) set(onScreen(last));
    },
    { threshold: [0, SHOWN] },
  );
  const stop = () => {
    observer.disconnect();
    set(false);
    open.delete(stop);
  };
  open.add(stop);
  observer.observe(layer);
  return stop;
}

/** Ends every cover (plugin unload). */
export function removeNativeChromeCovers(): void {
  for (const stop of [...open]) stop();
}
