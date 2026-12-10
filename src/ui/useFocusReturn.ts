// Focus rules shared by the layers that cover the view (the dialog `Modal`, a card full screen): when the layer closes,
// the focus goes back to what opened it, else to the app; while it is open, Tab stays inside it. Without the return, the focus
// would fall to the body and Obsidian's key scope of the view would no longer be active.
import type { RefObject } from "preact";
import { useEffect } from "preact/hooks";

export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Remembers what had the focus when the layer opened and gives it back when the layer goes: the focus returns to the opener
 * (if it is in this app and still there), else to the app itself, unless the user moved the focus elsewhere meanwhile.
 * Call it before anything moves the focus into the layer.
 */
export function useFocusReturn(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const doc = el.ownerDocument;
    const opener = doc.activeElement as HTMLElement | null;
    return () => {
      const active = doc.activeElement;
      if (active && active !== doc.body && !el.contains(active)) return; // the user moved on
      const app = el.closest<HTMLElement>(".rz-app");
      // Only an opener inside this app counts (a command from an editor in another leaf opens it from outside).
      const back = opener && app?.contains(opener) && opener.isConnected && !el.contains(opener) ? opener : null;
      (back ?? app)?.focus({ preventScroll: true });
    };
  }, []);
}

/** Tab and Shift+Tab go round inside the layer, and a focus that lands elsewhere in the view is brought back (not one in an Obsidian dialog). */
export function useFocusTrap(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const inside = () => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => !e.hasAttribute("hidden"));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = inside();
      if (!items.length) {
        e.preventDefault();
        el.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = el.ownerDocument.activeElement;
      if (e.shiftKey && (active === first || active === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      // Only a focus that lands elsewhere in the plugin's own view is brought back; one that goes into an Obsidian dialog or the
      // outside of the view (a modal opened over it) is left alone.
      const target = e.target as Node | null;
      const view = el.closest(".rz-app");
      if (target && view?.contains(target) && !el.contains(target)) (inside()[0] ?? el).focus({ preventScroll: true });
    };
    el.addEventListener("keydown", onKey);
    el.ownerDocument.addEventListener("focusin", onFocusIn);
    return () => {
      el.removeEventListener("keydown", onKey);
      el.ownerDocument.removeEventListener("focusin", onFocusIn);
    };
  }, []);
}
