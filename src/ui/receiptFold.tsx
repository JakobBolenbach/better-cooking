// The fold of the review (issue #514): a reading row or the one-line head that opens its fields below it. The fields stay in the page (so what was typed is kept
// and `aria-controls` has its target) but are hidden from sight, Tab and screen readers while closed. Opening moves the focus into the first field, closing back to the
// button. Opening and closing animate height and opacity (src/plugin.css, "The fold of the review"). Part of the UI from src/ui/receiptReview.tsx, without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";

let counter = 0;

/** The state of one fold: open or closed, the ids the button and the body share, and the focus that follows a toggle by the user (not the start state). */
export function useFold(startOpen: boolean) {
  const [open, setOpen] = useState(startOpen);
  const [id] = useState(() => `rz-bon-auf-${++counter}`);
  const button = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const byUser = useRef(false);
  useEffect(() => {
    if (!byUser.current) return;
    byUser.current = false;
    if (open) body.current?.querySelector<HTMLElement>("input,select")?.focus();
    else button.current?.focus();
  }, [open]);
  const toggle = () => {
    byUser.current = true;
    setOpen(!open);
  };
  return { open, id, button, body, toggle };
}

/** The body of a fold: a grid row that grows from 0 to its content, so no height is measured. */
export function FoldBody(p: { fold: ReturnType<typeof useFold>; children: ComponentChildren }) {
  return (
    <div id={p.fold.id} ref={p.fold.body} class={`rz-bon-auf${p.fold.open ? " offen" : ""}`}>
      <div class="rz-bon-auf-innen">{p.children}</div>
    </div>
  );
}
