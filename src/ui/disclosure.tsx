// A `<details>` whose label follows its state ("More" closed, "Less" open) with a chevron that turns (design guide, "Disclosures"). The state comes from the
// `toggle` event, so a click, the keyboard and the browser's own find-in-page all keep the label true.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Icon } from "./icons";

export function Disclosure(p: {
  /** Class of the `<details>`. */
  class?: string;
  /** What the summary says while it is closed and while it is open; the same text twice is right for a noun ("Choose parts"). */
  closedLabel: string;
  openLabel: string;
  /** The accessible name when the visible words are not enough ("Show more about Name"); each falls back to the visible text. */
  closedAria?: string;
  openAria?: string;
  /** Opens (at the start, and each time it turns true) where the page has nothing else to show; the user's toggles decide afterwards, and it never closes by itself. */
  startOpen?: boolean;
  children: ComponentChildren;
}) {
  const [open, setOpen] = useState(!!p.startOpen);
  useEffect(() => {
    if (p.startOpen) setOpen(true);
  }, [p.startOpen]);
  const text = open ? p.openLabel : p.closedLabel;
  return (
    <details class={p.class} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary class="rz-aufklapp" aria-label={(open ? p.openAria : p.closedAria) ?? text}>
        <Icon n="unten" large={16} className={open ? "auf" : ""} />
        <span>{text}</span>
      </summary>
      {p.children}
    </details>
  );
}
