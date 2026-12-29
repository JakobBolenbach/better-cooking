// Measures the space of the code on the full screen of a card and follows it (rotation, window size). The rules are in
// src/cardSize.ts. Without a measurement (no layout, as in tests) the style sheet alone sizes the code.
import type { RefObject } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { headerBeside, PHONE_LANDSCAPE, type Box, type Code, type Content, type Screen } from "../cardSize";

export type Measured = Omit<Code, "modules">;

const windowOf = (el: Element) => el.ownerDocument.defaultView ?? window;
const isPhone = (el: Element) => windowOf(el).matchMedia?.(PHONE_LANDSCAPE).matches === true;

/** The content box of the full screen `el`; null without a layout. */
function screenOf(el: Element): Screen | null {
  if (!el.clientWidth) return null;
  const s = windowOf(el).getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  return {
    width: el.clientWidth - px(s.paddingLeft) - px(s.paddingRight),
    height: el.clientHeight - px(s.paddingTop) - px(s.paddingBottom),
    footer: !!el.querySelector(".rz-kk-voll-fuss"),
  };
}

/** The space around `code` in its parent, less what stands under it (the number and the gap). */
function measure(code: Element): Measured | null {
  const box = code.parentElement;
  const full = box?.parentElement;
  const screen = full ? screenOf(full) : null;
  if (!box || !screen) return null;
  const below = code.nextElementSibling;
  const gap = below ? parseFloat(windowOf(code).getComputedStyle(box).rowGap) || 0 : 0;
  const height = box.clientHeight - gap - (below?.getBoundingClientRect().height ?? 0);
  return {
    room: { width: box.clientWidth, height },
    middle: box.clientHeight,
    screen,
    phone: isPhone(code),
    dpr: windowOf(code).devicePixelRatio || 1,
  };
}

/** Calls `read` now and whenever one of the elements changes its size. */
function follow(elements: (Element | null)[], read: () => void): (() => void) | undefined {
  read();
  if (typeof ResizeObserver === "undefined") return;
  const watch = new ResizeObserver(read);
  for (const el of elements) if (el) watch.observe(el);
  return () => watch.disconnect();
}

export function useCardSize(): { ref: RefObject<SVGSVGElement>; space: Measured | null } {
  const ref = useRef<SVGSVGElement>(null);
  const [space, setSpace] = useState<Measured | null>(null);
  useLayoutEffect(() => {
    const code = ref.current;
    if (!code) return;
    return follow([code.parentElement, code.nextElementSibling], () => setSpace(measure(code)));
  }, []);
  return { ref, space };
}

interface Middle {
  box: Box | null;
  /** Whether the full screen is wider than high. Not the middle: its shape follows the place of the header. */
  landscape: boolean;
}

/** The free area in the middle of the screen `middle`, and the orientation of the screen. */
export function useMiddle(middle: RefObject<HTMLElement>): Middle {
  const [found, setFound] = useState<Middle>({ box: null, landscape: false });
  useLayoutEffect(() => {
    const el = middle.current;
    if (!el) return;
    return follow([el], () => {
      const box = el.clientWidth ? { width: el.clientWidth, height: el.clientHeight } : null;
      const full = el.parentElement;
      setFound({ box, landscape: !!full && full.clientWidth > full.clientHeight });
    });
  }, [middle]);
  return found;
}

/** Whether the header stands beside `content`; null: not known yet (a photo that is still loading), so it does not. */
export function useHeaderBeside(root: RefObject<HTMLElement>, content: Content | null): boolean {
  const [beside, setBeside] = useState(false);
  const key = JSON.stringify(content);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    return follow([el], () => {
      const screen = screenOf(el);
      setBeside(!!content && !!screen && isPhone(el) && headerBeside(screen, content));
    });
  }, [root, key]);
  return beside;
}
