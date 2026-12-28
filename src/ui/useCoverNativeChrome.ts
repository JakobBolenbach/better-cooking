// While a layer is open and on screen, Obsidian mobile hides its native buttons over it (#714, src/nativeCover.ts).
import type { RefObject } from "preact";
import { useEffect } from "preact/hooks";
import { coverWhileShown } from "../nativeCover";

export function useCoverNativeChrome(layer: RefObject<HTMLElement>): void {
  useEffect(() => (layer.current ? coverWhileShown(layer.current) : undefined), []);
}
