// Whether something else inside an element is a primary button (`rz-knopf-haupt`) right now (#647): the fetch bar asks for a fetch, the hint asks for a place, a notice asks
// for a yes. The page "Shopping plan" has one primary button per screen (design guide), so its own button steps back to a neutral one while another is loud. The bars change
// by themselves (a run ends, a notice is answered), so the element is watched, not the page's state. The button that asks is marked `data-go-list` and does not count.
import type { RefObject } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";

export function useOtherPrimary(root: RefObject<HTMLElement>): boolean {
  const [other, setOther] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const check = () => setOther(!!el.querySelector(".rz-knopf-haupt:not([data-go-list])"));
    check();
    const watch = new MutationObserver(check);
    watch.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    return () => watch.disconnect();
  }, []);
  return other;
}
