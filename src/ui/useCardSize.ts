// Measures the space the code of a card has on the full screen and follows it (rotation, window size). The sizes come from
// src/cardSize.ts. Without a measurement (no layout, as in tests) the style sheet alone sizes the code.
import type { RefObject } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Space } from "../cardSize";

export type Measured = Omit<Space, "modules"> & { side: boolean };

/** The space around `code` in its parent, less what stands under it (the number and the gap). */
function measure(code: Element): Measured | null {
  const box = code.parentElement;
  const screen = box?.parentElement;
  if (!box || !screen || !box.clientWidth) return null;
  const view = code.ownerDocument.defaultView ?? window;
  const below = code.nextElementSibling;
  const gap = below ? parseFloat(view.getComputedStyle(box).rowGap) || 0 : 0;
  return {
    width: box.clientWidth,
    height: Math.max(0, box.clientHeight - gap - (below?.getBoundingClientRect().height ?? 0)),
    // the style sheet alone decides where the header stands: a grid puts it beside the code
    side: view.getComputedStyle(screen).display === "grid",
  };
}

export function useCardSize(): { ref: RefObject<SVGSVGElement>; space: Measured | null } {
  const ref = useRef<SVGSVGElement>(null);
  const [space, setSpace] = useState<Measured | null>(null);
  useLayoutEffect(() => {
    const code = ref.current;
    if (!code) return;
    const read = () => setSpace(measure(code));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    for (const el of [code.parentElement, code.nextElementSibling]) if (el) watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { ref, space };
}
