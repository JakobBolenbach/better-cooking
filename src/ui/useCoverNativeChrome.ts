// While a layer is open and on screen, Obsidian mobile hides its native buttons over it (#714, src/nativeCover.ts).
import type { RefObject } from "preact";
import { useLayoutEffect } from "preact/hooks";
import { coverWhileShown } from "../nativeCover";

export function useCoverNativeChrome(layer: RefObject<HTMLElement>): void {
  // A layout effect: the layer is in its place before it is painted, and the page under it before it shows again.
  useLayoutEffect(() => (layer.current ? coverWhileShown(layer.current) : undefined), []);
}
