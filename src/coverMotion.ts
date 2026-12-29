// A change of the covered state while a layer is on screen (a sidebar, another tab) moves the view by the height of
// Obsidian's header and the foot of the layer by the height of its bar: both glide there (#730, src/nativeCover.ts).
// At open nothing moves, the layer is in its place from the first frame.
const DURATION = 200;
/** What moves at the foot: the buttons of cooking mode (their box stays, its padding changes) and the card's footer. */
const FOOT = ".rz-koch-fuss > button, .rz-kk-voll-fuss";

const running = new WeakMap<HTMLElement, Animation[]>();

/** Runs `change`, which sets the new layout, and animates from what was on screen before. */
export function glide(view: HTMLElement, change: () => void): void {
  const win = view.ownerDocument.defaultView ?? window;
  if (!view.animate || win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return change();
  const top = () => win.getComputedStyle(view).marginTop;
  const feet = Array.from(view.querySelectorAll<HTMLElement>(FOOT));
  const from = { top: top(), feet: feet.map((f) => f.getBoundingClientRect().bottom) };
  running.get(view)?.forEach((a) => a.cancel()); // after reading: a change on the way starts where it is
  change();
  const to = top();
  const moves = [
    view.animate([{ marginTop: from.top }, { marginTop: to }], { duration: DURATION, easing: "ease-out" }),
  ];
  feet.forEach((foot, i) => {
    const by = from.feet[i] - foot.getBoundingClientRect().bottom;
    if (!by) return;
    const frames = [{ transform: `translateY(${by}px)` }, { transform: "none" }];
    moves.push(foot.animate(frames, { duration: DURATION, easing: "ease-out" }));
  });
  running.set(view, moves);
}
