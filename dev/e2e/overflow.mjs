// The page must not be wider than its scroller (a long recipe title once made the shopping list scroll sideways, #303).
// `scrollWidth > clientWidth` alone is blind to a page that clips its overflow (`overflow-x: clip` on .rz-uebersicht),
// and a clipped overflow hides content instead of showing a scroll bar, so every element is measured against the
// scroller's content box. Runs inside the page (Playwright serialises the function): it must not use anything from this file.

/**
 * Elements of the active scroller (the open detail layer, else the main area of the view) that reach past its right edge.
 * Left out: what sits inside a deliberate sideways scroller or clipper (overflow-x auto, scroll or hidden, such as the
 * category chips) and what is fixed to the window (the bubble, the bottom bar) or covers the whole view on purpose (the layer
 * of a dialog, `.rz-fenster-grund`, and the full screen of a card, `.rz-kk-voll`, which also lie over the scroll bar; what they hold is
 * measured against the layer, not the scroller).
 * @returns {string} empty when nothing sticks out, else a short description
 */
export function sidewaysOverflow(view) {
  const scroller =
    document.querySelector(`${view} .rz-detail-ebene.offen .rz-detail`) ?? document.querySelector(`${view} .rz-haupt`);
  if (!scroller) return "";
  const box = scroller.getBoundingClientRect();
  const edge = box.left + scroller.clientLeft + scroller.clientWidth;
  const layers = ".rz-fenster-grund, .rz-kk-voll";
  // Only the layer itself is exempt: what a dialog holds is measured like the rest (it must not stick out of the view).
  const inside = (el, name, self = false) => {
    const s = getComputedStyle(el);
    return name === "fixed"
      ? s.position === "fixed" || (self && el.matches(layers))
      : ["auto", "scroll", "hidden"].includes(s.overflowX);
  };
  const out = [];
  if (scroller.scrollWidth > scroller.clientWidth + 1)
    out.push(`${scroller.className} scrolls sideways: ${scroller.scrollWidth} > ${scroller.clientWidth}`);
  for (const el of scroller.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    // what a dialog holds is measured against its layer (which covers the scroll bar), not against the scroller's content box
    const layer = el.closest(layers);
    const limit = layer && layer !== el ? layer.getBoundingClientRect().right : edge;
    if (r.width === 0 || r.height === 0 || r.right <= limit + 1) continue;
    if (inside(el, "fixed", true)) continue;
    let held = false;
    for (let p = el.parentElement; p && p !== scroller; p = p.parentElement)
      if (inside(p, "fixed") || inside(p, "x")) held = true;
    if (!held)
      out.push(
        `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").split(" ")[0]} ends at ${Math.round(r.right)} > ${Math.round(limit)}`,
      );
  }
  return out.slice(0, 4).join("; ");
}
